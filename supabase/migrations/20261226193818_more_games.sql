-- Guess the Number, Guess the Equation and Word Builder. The answers sit in private.game_keys, and each try is checked here.

-- key: {"number": 42, "clues": ["…", "…"]}. A clue arrives after the second and fourth misses.
create function private.guess_number(game uuid, guess integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  playing public.games := private.open_game(game, 'number');
  secret jsonb := (select k.key from private.game_keys k where k.game_id = game);
  answer integer := (secret ->> 'number')::integer;
  tried jsonb := coalesce(playing.progress -> 'tried', '[]');
  misses integer := jsonb_array_length(tried);
  reply jsonb;
begin
  if guess is null or guess not between 1 and (playing.puzzle ->> 'max')::integer or tried @> to_jsonb(guess) then
    raise exception 'bad_guess' using errcode = 'P0001';
  end if;
  update public.games g set progress = jsonb_build_object('tried', tried || to_jsonb(guess)) where g.id = game;
  if guess = answer then
    return jsonb_build_object('say', 'yes', 'end', private.end_game(game, playing.user_id, true));
  end if;
  misses := misses + 1;
  reply := jsonb_build_object('say', case when guess < answer then 'higher' else 'lower' end);
  if misses >= (playing.puzzle ->> 'tries')::integer then
    return reply || jsonb_build_object('answer', answer, 'end', private.end_game(game, playing.user_id, false));
  end if;
  if misses in (2, 4) then reply := reply || jsonb_build_object('clue', secret -> 'clues' -> (misses / 2 - 1)); end if;
  return reply;
end;
$$;

-- key: the equation, and the same one the other way round when the order doesn't matter.
-- Marks, one for each place: r is right, m belongs somewhere else, n isn't in it.
create function private.guess_equation(game uuid, guess text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  playing public.games := private.open_game(game, 'equation');
  secret jsonb := (select k.key from private.game_keys k where k.game_id = game);
  answer text := secret ->> 0;
  size integer := char_length(answer);
  spare text := '';
  marks text := '';
  tried jsonb := coalesce(playing.progress -> 'tried', '[]');
  place integer;
  reply jsonb;
begin
  if guess is null or char_length(guess) <> size or guess !~ '^[0-9+×=-]+$' then
    raise exception 'bad_guess' using errcode = 'P0001';
  end if;
  tried := tried || to_jsonb(guess);
  update public.games g set progress = jsonb_build_object('tried', tried) where g.id = game;
  if secret @> to_jsonb(guess) then
    return jsonb_build_object('marks', repeat('r', size), 'end', private.end_game(game, playing.user_id, true));
  end if;
  for i in 1..size loop
    if substr(guess, i, 1) <> substr(answer, i, 1) then spare := spare || substr(answer, i, 1); end if;
  end loop;
  for i in 1..size loop
    place := position(substr(guess, i, 1) in spare);
    if substr(guess, i, 1) = substr(answer, i, 1) then
      marks := marks || 'r';
    elsif place > 0 then
      marks := marks || 'm';
      spare := overlay(spare placing '' from place for 1);
    else
      marks := marks || 'n';
    end if;
  end loop;
  reply := jsonb_build_object('marks', marks);
  if jsonb_array_length(tried) >= (playing.puzzle ->> 'tries')::integer then
    return reply || jsonb_build_object('answer', answer, 'end', private.end_game(game, playing.user_id, false));
  end if;
  return reply;
end;
$$;

-- key: every word that can be made, everyday words first. No word means the player has had enough.
create function private.build_word(game uuid, word text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  playing public.games := private.open_game(game, 'builder');
  words jsonb := (select k.key from private.game_keys k where k.game_id = game);
  found_words jsonb := coalesce(playing.progress -> 'found', '[]');
  won boolean;
begin
  if word is not null then
    if found_words @> to_jsonb(word) then return jsonb_build_object('say', 'again'); end if;
    if not words @> to_jsonb(word) then return jsonb_build_object('say', 'no'); end if;
    found_words := found_words || to_jsonb(word);
    update public.games g set progress = jsonb_build_object('found', found_words) where g.id = game;
    if jsonb_array_length(found_words) < (playing.puzzle ->> 'need')::integer then return jsonb_build_object('say', 'yes'); end if;
  end if;
  won := jsonb_array_length(found_words) >= (playing.puzzle ->> 'need')::integer;
  return jsonb_build_object('say', case when word is null then 'stop' else 'yes' end, 'end', private.end_game(game, playing.user_id, won),
    'missed', (select coalesce(jsonb_agg(m.w), '[]') from (select x.w from jsonb_array_elements_text(words) with ordinality x (w, n) where not found_words @> to_jsonb(x.w) order by x.n limit 12) m));
end;
$$;

create function public.guess_number(game uuid, guess integer) returns jsonb language sql security invoker set search_path = '' as $$ select private.guess_number(game, guess); $$;
create function public.guess_equation(game uuid, guess text) returns jsonb language sql security invoker set search_path = '' as $$ select private.guess_equation(game, guess); $$;
create function public.build_word(game uuid, word text default null) returns jsonb language sql security invoker set search_path = '' as $$ select private.build_word(game, word); $$;
revoke execute on function private.guess_number(uuid, integer), private.guess_equation(uuid, text), private.build_word(uuid, text),
  public.guess_number(uuid, integer), public.guess_equation(uuid, text), public.build_word(uuid, text) from public, anon, authenticated;
grant execute on function private.guess_number(uuid, integer), private.guess_equation(uuid, text), private.build_word(uuid, text),
  public.guess_number(uuid, integer), public.guess_equation(uuid, text), public.build_word(uuid, text) to authenticated;
