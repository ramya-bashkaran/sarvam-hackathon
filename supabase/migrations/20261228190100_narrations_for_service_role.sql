-- Deleting a voice (or an account) finds that reader's narrations and removes them, and only our server does that.
grant select, delete on public.narrations to service_role;
