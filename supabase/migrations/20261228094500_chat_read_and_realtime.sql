-- Chat: who has read what, and who may listen in on a chat's live channel.

-- 1. Read pointers. Only moves forward, and only in a chat the reader can open.
create or replace function public.mark_chat_read(p_channel_id uuid, p_message_id bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if not private.is_full_reader() or not private.can_access_channel(p_channel_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.chat_reads as r (channel_id, user_id, last_read_message_id, last_read_at)
  values (p_channel_id, reader, greatest(p_message_id, 0), now())
  on conflict (channel_id, user_id) do update
    set last_read_message_id = greatest(r.last_read_message_id, excluded.last_read_message_id), last_read_at = now();
  return true;
end;
$$;

-- Unread messages (up to 99) in the club and direct chats of this reader, and in book rooms they have opened.
create or replace function public.unread_chats() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('channelId', c.id, 'kind', c.kind, 'groupId', c.group_id, 'bookId', c.book_id, 'unread', u.n)), '[]'::jsonb)
  from public.chat_channels c
  left join public.chat_reads r on r.channel_id = c.id and r.user_id = (select auth.uid())
  cross join lateral (
    select count(*) n from (
      select 1 from public.chat_messages m
      where m.channel_id = c.id and m.id > coalesce(r.last_read_message_id, 0) and m.user_id <> (select auth.uid()) and private.chat_can_see(m)
      limit 99
    ) x
  ) u
  where private.is_full_reader() and private.can_access_channel(c.id) and u.n > 0
    and (c.kind in ('group', 'dm') or r.user_id is not null);
$$;

revoke execute on function public.mark_chat_read(uuid, bigint), public.unread_chats() from public, anon;
grant execute on function public.mark_chat_read(uuid, bigint), public.unread_chats() to authenticated;

-- 2. Live channels. A chat's typing and online dots travel on the topic community:chat:<channel id>.
-- Only people who can open that chat may join it. Supabase checks these policies when a private channel is joined.
create or replace function private.can_use_chat_topic(topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when topic ~ '^community:chat:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.can_access_channel(substring(topic from 16)::uuid)
    else false
  end;
$$;
revoke execute on function private.can_use_chat_topic(text) from public, anon;
grant execute on function private.can_use_chat_topic(text) to authenticated;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    drop policy if exists "Readers listen to their chats" on realtime.messages;
    create policy "Readers listen to their chats" on realtime.messages
      for select to authenticated using (private.can_use_chat_topic((select realtime.topic())));
    drop policy if exists "Readers speak in their chats" on realtime.messages;
    create policy "Readers speak in their chats" on realtime.messages
      for insert to authenticated with check (private.can_use_chat_topic((select realtime.topic())));
  end if;
end $$;

-- 3. A chapter thread also tells when a post was edited and how many reactions it has (and which are the reader's own).
create or replace function private.group_talk(this_group uuid, chapter integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when chapter <= private.member_reach(this_group, (select auth.uid())) then (
    select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'body', t.body, 'card', t.card, 'at', t.created_at, 'editedAt', t.edited_at,
      'name', coalesce(p.display_name, 'Reader'), 'avatar', p.avatar, 'isMine', t.user_id = (select auth.uid()),
      'reactions', (select coalesce(jsonb_agg(jsonb_build_object('emoji', r.emoji, 'count', r.n, 'mine', r.mine) order by r.emoji), '[]')
        from (select x.emoji, count(*) n, bool_or(x.user_id = (select auth.uid())) mine from public.post_reactions x where x.post_id = t.id group by x.emoji) r)
      ) order by t.id), '[]')
    from (select x.* from public.group_posts x where x.group_id = this_group and x.chapter_position = chapter and private.can_see_post(x) order by x.id desc limit 200) t
    left join public.profiles p on p.id = t.user_id) end;
$$;
