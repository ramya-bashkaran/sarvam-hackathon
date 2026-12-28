-- A short bio a reader writes about themselves. Only people in the same group see it, on the group's member list.

alter table public.profiles add column bio text not null default '' check (char_length(bio) <= 160);

-- Same as before, and each person in the group now carries their bio.
create or replace function private.group_home(this_group uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.group_summary(g) || case when not private.is_member(g.id) then '{}' else jsonb_build_object(
    'inviteCode', g.invite_code,
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', m.user_id, 'name', coalesce(p.display_name, 'Reader'), 'avatar', p.avatar, 'bio', coalesce(p.bio, ''), 'reach', private.member_reach(g.id, m.user_id),
        'isMe', m.user_id = (select auth.uid()), 'isOwner', m.user_id = g.owner_id, 'isAdmin', m.role = 'admin' or m.user_id = g.owner_id,
        'canFollow', coalesce(p.can_be_followed, false),
        'following', exists (select 1 from public.follows f where f.follower_id = (select auth.uid()) and f.followed_id = m.user_id)) order by private.member_reach(g.id, m.user_id) desc, m.joined_at), '[]')
      from public.group_members m left join public.profiles p on p.id = m.user_id where m.group_id = g.id and m.removed_at is null),
    'posts', (select coalesce(jsonb_object_agg(c.chapter_position, c.n), '{}') from (select t.chapter_position, count(*) n from public.group_posts t where t.group_id = g.id group by 1) c),
    'reported', case when private.is_group_admin(g.id) then (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'chapter', t.chapter_position, 'body', t.body, 'name', coalesce(p.display_name, 'Reader'), 'reports', r.n) order by r.n desc), '[]')
      from public.group_posts t left join public.profiles p on p.id = t.user_id
      join lateral (select count(*) n from private.post_reports x where x.post_id = t.id) r on r.n > 0 where t.group_id = g.id) else '[]' end) end
  from public.groups g
  where g.id = this_group and (private.is_member(g.id) or (g.is_public and (select auth.uid()) is not null
    and not exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = (select auth.uid()))));
$$;
