
-- Community search by genre: clubs, public reading rooms, public book channels and public competitions.
-- One function answers it, and it only returns what the reader may open: private clubs only to their members,
-- a club shelf book only to the club's members, and nothing at all to guests.

create index if not exists groups_genre_idx on public.groups (genre) where is_public;
create index if not exists books_catalogue_genre_idx on public.books (genre) where owner_id is null;

-- kinds: any of 'club', 'room', 'book', 'competition' (all when null). Pages are p_limit long, from p_cursor on.
create or replace function public.community_search(
  p_query text default null,
  p_genre text default null,
  p_kinds text[] default null,
  p_cursor integer default 0,
  p_limit integer default 20
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  q text := nullif(btrim(coalesce(p_query, '')), '');
  pat text;
  kinds text[] := coalesce(p_kinds, array['club', 'room', 'book', 'competition']);
  lim integer := least(greatest(coalesce(p_limit, 20), 1), 30);
  skip integer := least(greatest(coalesce(p_cursor, 0), 0), 1000);
  found_rows jsonb;
  n integer;
begin
  if not private.is_full_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_genre is not null and p_genre not in ('general', 'scifi', 'fantasy', 'romance', 'horror', 'children', 'study', 'mystery', 'history') then
    raise exception 'bad_genre' using errcode = '22023';
  end if;
  if not kinds <@ array['club', 'room', 'book', 'competition'] or cardinality(kinds) = 0 then
    raise exception 'bad_kinds' using errcode = '22023';
  end if;
  if q is not null then
    if char_length(q) > 80 then
      raise exception 'bad_query' using errcode = '22023';
    end if;
    pat := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  select coalesce(jsonb_agg(to_jsonb(p) - 'ord' order by p.ord, p.title, p.id), '[]'::jsonb), count(*) into found_rows, n
    from (
      select * from (
        select 'club'::text as kind, g.id::text as id, g.name as title, g.title as subtitle, g.genre, 1 as ord
          from public.groups g
         where 'club' = any (kinds)
           and (g.is_public or private.is_member(g.id))
           and (p_genre is null or g.genre = p_genre)
           and (q is null or g.name ilike pat or g.title ilike pat or g.author ilike pat or g.about ilike pat
                or (private.is_member(g.id) and exists (
                      select 1 from public.group_books gb join public.books b on b.id = gb.book_id
                       where gb.group_id = g.id and b.title ilike pat)))
        union all
        select 'room', r.id::text, r.name, coalesce((select b.title from public.books b where b.id = r.book_id), ''), r.genre, 2
          from public.reading_rooms r
         where 'room' = any (kinds) and r.closed_at is null and r.is_public
           and (p_genre is null or r.genre = p_genre)
           and (q is null or r.name ilike pat or r.about ilike pat)
        union all
        select 'book', b.id::text, b.title, b.author, b.genre, 3
          from public.books b
         where 'book' = any (kinds) and b.owner_id is null and b.chapter_count > 0
           and (p_genre is null or b.genre = p_genre)
           and (q is null or b.title ilike pat or b.author ilike pat)
        union all
        select 'competition', c.id::text, c.title, c.type, c.genre, 4
          from public.competitions c
         where 'competition' = any (kinds) and c.visibility = 'public' and c.status = 'open' and c.ends_at > now()
           and (p_genre is null or c.genre = p_genre)
           and (q is null or c.title ilike pat or c.about ilike pat)
      ) hits
      order by ord, title, id
      offset skip limit lim + 1
    ) p;

  -- One extra row is read to know whether there is a next page, and is not returned.
  return jsonb_build_object(
    'items', (select coalesce(jsonb_agg(t.e order by t.o), '[]'::jsonb) from jsonb_array_elements(found_rows) with ordinality t(e, o) where t.o <= lim),
    'next', case when n > lim then skip + lim else null end
  );
end;
$$;

revoke all on function public.community_search(text, text, text[], integer, integer) from public, anon;
grant execute on function public.community_search(text, text, text[], integer, integer) to authenticated;
