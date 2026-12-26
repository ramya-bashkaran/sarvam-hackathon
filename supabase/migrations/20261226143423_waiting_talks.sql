-- Conversations without a card wait in the Cards tab until the reader keeps or declines one.
alter table public.talks add column card_settled_at timestamptz;
comment on column public.talks.card_settled_at is 'When the reader kept a card from this talk, or said they did not want one.';
update public.talks t set card_settled_at = now() where exists (select 1 from public.cards c where c.talk_id = t.id);
grant update (card_settled_at) on public.talks to authenticated;

create function private.settle_talk_card() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.talks set card_settled_at = now() where id = new.talk_id;
  return new;
end;
$$;
revoke execute on function private.settle_talk_card() from public;
create trigger settle_talk_card after insert on public.cards
  for each row when (new.talk_id is not null) execute function private.settle_talk_card();
