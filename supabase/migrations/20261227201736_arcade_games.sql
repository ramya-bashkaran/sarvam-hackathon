-- Catch the Honey and Bee Reflex. The game holds the schedule, the browser sends back what the reader did,
-- and the database works out the result, so the browser can't just say it won.

alter table public.games drop constraint games_kind_check;
alter table public.games add constraint games_kind_check
  check (kind in ('match', 'guess', 'ladder', 'number', 'equation', 'builder', 'honey', 'reflex'));

-- hits: the drops that touched the basket, counted from 0. Honey missed and leaves caught are misses.
create function private.finish_honey(game uuid, hits integer[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  playing public.games := private.open_game(game, 'honey');
  drops jsonb := playing.puzzle -> 'drops';
  total integer := jsonb_array_length(drops);
  score integer := 0;
  missed integer := 0;
  needs integer := 0;
begin
  if hits is null or cardinality(hits) > total
    or exists (select 1 from unnest(hits) h where h is null or h not between 0 and total - 1)
    or cardinality(hits) <> (select count(distinct h) from unnest(hits) h) then
    raise exception 'bad_log' using errcode = 'P0001';
  end if;
  for n in 0..total - 1 loop
    if ((drops -> n ->> 'leaf')::boolean) = (n = any (hits)) then
      missed := missed + 1;
    elsif not (drops -> n ->> 'leaf')::boolean then
      score := score + 1;
    end if;
    needs := (drops -> n ->> 'at')::integer + (playing.puzzle ->> 'fall')::integer;
    exit when score >= (playing.puzzle ->> 'win')::integer or missed >= (playing.puzzle ->> 'lose')::integer;
  end loop;
  -- The last drop has to have landed by now.
  if now() - playing.created_at < make_interval(secs => needs / 1000.0) then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  return private.end_game(game, playing.user_id, score >= (playing.puzzle ->> 'win')::integer);
end;
$$;

-- taps: the rounds where the reader tapped the flower, counted from 0. A bug ends the game.
create function private.finish_reflex(game uuid, taps integer[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  playing public.games := private.open_game(game, 'reflex');
  rounds jsonb := playing.puzzle -> 'rounds';
  total integer := jsonb_array_length(rounds);
  score integer := 0;
  needs integer := total * (playing.puzzle ->> 'step')::integer;
  victory boolean := false;
begin
  if taps is null or cardinality(taps) > total
    or exists (select 1 from unnest(taps) t where t is null or t not between 0 and total - 1)
    or cardinality(taps) <> (select count(distinct t) from unnest(taps) t) then
    raise exception 'bad_log' using errcode = 'P0001';
  end if;
  for n in 0..total - 1 loop
    continue when not (n = any (taps));
    if (rounds -> n ->> 'bee')::boolean then score := score + 1; end if;
    if not (rounds -> n ->> 'bee')::boolean or score >= (playing.puzzle ->> 'win')::integer then
      victory := (rounds -> n ->> 'bee')::boolean;
      needs := n * (playing.puzzle ->> 'step')::integer;
      exit;
    end if;
  end loop;
  -- Round n only shows from n steps in.
  if now() - playing.created_at < make_interval(secs => needs / 1000.0) then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  return private.end_game(game, playing.user_id, victory);
end;
$$;

create function public.finish_honey(game uuid, hits integer[]) returns jsonb
language sql security invoker set search_path = '' as $$ select private.finish_honey(game, hits); $$;
create function public.finish_reflex(game uuid, taps integer[]) returns jsonb
language sql security invoker set search_path = '' as $$ select private.finish_reflex(game, taps); $$;

revoke execute on function private.finish_honey(uuid, integer[]), private.finish_reflex(uuid, integer[]),
  public.finish_honey(uuid, integer[]), public.finish_reflex(uuid, integer[]) from public, anon, authenticated;
grant execute on function private.finish_honey(uuid, integer[]), private.finish_reflex(uuid, integer[]),
  public.finish_honey(uuid, integer[]), public.finish_reflex(uuid, integer[]) to authenticated;
