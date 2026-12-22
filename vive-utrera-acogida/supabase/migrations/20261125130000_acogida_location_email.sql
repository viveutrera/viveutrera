begin;

alter table public.acogida_locations add column email text;

grant select (email), insert (email), update (email)
on public.acogida_locations to authenticated;

commit;
