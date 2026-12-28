-- Group admins and owners hear about people who joined in the last 7 days. Plain members and guests hear nothing.
-- The owner's own row is the group being created, not a join.

create or replace function public.new_members() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('groupId', m.group_id, 'groupName', m.group_name, 'name', coalesce(p.display_name, 'A reader'), 'joinedAt', m.joined_at)
    order by m.joined_at desc), '[]'::jsonb)
  from (
    select x.group_id, x.user_id, x.joined_at, g.name group_name
    from public.group_members x join public.groups g on g.id = x.group_id
    where x.removed_at is null and x.user_id <> (select auth.uid()) and x.user_id <> g.owner_id
      and x.joined_at > now() - interval '7 days' and private.is_group_admin(x.group_id)
    order by x.joined_at desc limit 50
  ) m
  left join public.profiles p on p.id = m.user_id
  where private.is_full_reader();
$$;

revoke execute on function public.new_members() from public, anon;
grant execute on function public.new_members() to authenticated;
