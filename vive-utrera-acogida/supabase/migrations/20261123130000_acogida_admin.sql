begin;

create table public.acogida_admins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  role text not null check (role in ('superadmin', 'admin')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.acogida_audit_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  entity_type text not null,
  entity_id uuid not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  details jsonb not null,
  created_at timestamptz not null default now()
);
create index acogida_audit_created_idx on public.acogida_audit_log (created_at desc, id);

alter table public.acogida_admins enable row level security;
alter table public.acogida_audit_log enable row level security;
revoke all on public.acogida_admins, public.acogida_audit_log from public, anon, authenticated;

grant select (user_id, role, active) on public.acogida_admins to authenticated;
create policy acogida_view_own_membership on public.acogida_admins
for select to authenticated using (user_id = (select auth.uid()) and active);

create function public.acogida_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.acogida_admins a
    where a.user_id = (select auth.uid()) and a.active
  );
$$;
revoke all on function public.acogida_is_admin() from public, anon, authenticated;
grant execute on function public.acogida_is_admin() to authenticated;

grant select (id, user_id, entity_type, entity_id, action, details, created_at)
on public.acogida_audit_log to authenticated;
create policy acogida_admin_read on public.acogida_audit_log
for select to authenticated using ((select public.acogida_is_admin()));

create function public.acogida_audit_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and to_jsonb(old) = to_jsonb(new) then
    return new;
  end if;

  insert into public.acogida_audit_log (user_id, entity_type, entity_id, action, details)
  values (
    auth.uid(),
    tg_table_name,
    case when tg_op = 'DELETE' then old.id else new.id end,
    lower(tg_op),
    jsonb_build_object(
      'before', case when tg_op <> 'INSERT' then to_jsonb(old) end,
      'after', case when tg_op <> 'DELETE' then to_jsonb(new) end
    )
  );
  return null;
end;
$$;
revoke all on function public.acogida_audit_change() from public, anon, authenticated;

create function public.acogida_translation_author()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.updated_by := auth.uid();
  end if;
  return new;
end;
$$;
revoke all on function public.acogida_translation_author() from public, anon, authenticated;

create trigger acogida_set_translation_author before insert or update on public.acogida_ui_translations
for each row execute function public.acogida_translation_author();
create trigger acogida_set_translation_author before insert or update on public.acogida_location_translations
for each row execute function public.acogida_translation_author();

grant insert (code, name_native, name_es, active, text_enabled, position), update (name_native, name_es, active, text_enabled, position)
on public.acogida_languages to authenticated;
create policy acogida_admin_read on public.acogida_languages
for select to authenticated using ((select public.acogida_is_admin()));
create policy acogida_admin_insert on public.acogida_languages
for insert to authenticated with check (
  (select public.acogida_is_admin())
);
create policy acogida_admin_update on public.acogida_languages
for update to authenticated using ((select public.acogida_is_admin())) with check (
  (select public.acogida_is_admin())
);

grant insert (slug, icon, active, position), update (icon, active, position)
on public.acogida_categories to authenticated;
create policy acogida_admin_read on public.acogida_categories
for select to authenticated using ((select public.acogida_is_admin()));
create policy acogida_admin_insert on public.acogida_categories
for insert to authenticated with check (
  (select public.acogida_is_admin())
);
create policy acogida_admin_update on public.acogida_categories
for update to authenticated using ((select public.acogida_is_admin())) with check (
  (select public.acogida_is_admin())
);

grant insert (category_id, slug, address, latitude, longitude, phone, website, schedule, featured, status, position), update (category_id, address, latitude, longitude, phone, website, schedule, featured, status, position)
on public.acogida_locations to authenticated;
create policy acogida_admin_read on public.acogida_locations
for select to authenticated using ((select public.acogida_is_admin()));
create policy acogida_admin_insert on public.acogida_locations
for insert to authenticated with check (
  (select public.acogida_is_admin())
);
create policy acogida_admin_update on public.acogida_locations
for update to authenticated using ((select public.acogida_is_admin())) with check (
  (select public.acogida_is_admin())
);

grant insert (language_id, key, value), update (value)
on public.acogida_ui_translations to authenticated;
grant select (id) on public.acogida_ui_translations to authenticated;
create policy acogida_admin_read on public.acogida_ui_translations
for select to authenticated using ((select public.acogida_is_admin()));
create policy acogida_admin_insert on public.acogida_ui_translations
for insert to authenticated with check (
  (select public.acogida_is_admin())
  and exists (select 1 from public.acogida_languages l where l.id = language_id and l.text_enabled)
);
create policy acogida_admin_update on public.acogida_ui_translations
for update to authenticated using ((select public.acogida_is_admin())) with check (
  (select public.acogida_is_admin())
  and exists (select 1 from public.acogida_languages l where l.id = language_id and l.text_enabled)
);

grant insert (category_id, language_id, name, description), update (name, description)
on public.acogida_category_translations to authenticated;
grant select (id) on public.acogida_category_translations to authenticated;
create policy acogida_admin_read on public.acogida_category_translations
for select to authenticated using ((select public.acogida_is_admin()));
create policy acogida_admin_insert on public.acogida_category_translations
for insert to authenticated with check (
  (select public.acogida_is_admin())
  and exists (select 1 from public.acogida_languages l where l.id = language_id and l.text_enabled)
);
create policy acogida_admin_update on public.acogida_category_translations
for update to authenticated using ((select public.acogida_is_admin())) with check (
  (select public.acogida_is_admin())
  and exists (select 1 from public.acogida_languages l where l.id = language_id and l.text_enabled)
);

grant insert (location_id, language_id, name, description, directions, additional_info, status), update (name, description, directions, additional_info, status)
on public.acogida_location_translations to authenticated;
grant select (id) on public.acogida_location_translations to authenticated;
create policy acogida_admin_read on public.acogida_location_translations
for select to authenticated using ((select public.acogida_is_admin()));
create policy acogida_admin_insert on public.acogida_location_translations
for insert to authenticated with check (
  (select public.acogida_is_admin())
  and exists (select 1 from public.acogida_languages l where l.id = language_id and l.text_enabled)
);
create policy acogida_admin_update on public.acogida_location_translations
for update to authenticated using ((select public.acogida_is_admin())) with check (
  (select public.acogida_is_admin())
  and exists (select 1 from public.acogida_languages l where l.id = language_id and l.text_enabled)
);

create trigger acogida_log_change after insert or update or delete on public.acogida_languages
for each row execute function public.acogida_audit_change();
create trigger acogida_log_change after insert or update or delete on public.acogida_categories
for each row execute function public.acogida_audit_change();
create trigger acogida_log_change after insert or update or delete on public.acogida_locations
for each row execute function public.acogida_audit_change();
create trigger acogida_log_change after insert or update or delete on public.acogida_ui_translations
for each row execute function public.acogida_audit_change();
create trigger acogida_log_change after insert or update or delete on public.acogida_category_translations
for each row execute function public.acogida_audit_change();
create trigger acogida_log_change after insert or update or delete on public.acogida_location_translations
for each row execute function public.acogida_audit_change();
create trigger acogida_log_change after insert or update or delete on public.acogida_location_audios
for each row execute function public.acogida_audit_change();
create trigger acogida_log_change after insert or update or delete on public.acogida_admins
for each row execute function public.acogida_audit_change();

-- The published guide remains identical for visitors and signed-in administrators.
create or replace function public.acogida_public_guide()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'defaultLanguage', (select code from public.acogida_languages where is_default and active and text_enabled),
    'languages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', l.code,
        'label', case when l.text_enabled then l.name_native else l.name_es end,
        'active', l.active,
        'textEnabled', l.text_enabled
      ) order by l.position, l.code)
      from public.acogida_languages l where l.active
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_object_agg(l.code, texts.entries)
      from public.acogida_languages l
      cross join lateral (
        select jsonb_object_agg(t.key, t.value) as entries
        from public.acogida_ui_translations t where t.language_id = l.id
      ) texts
      where l.active and l.text_enabled and texts.entries is not null
    ), '{}'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.slug, 'icon', coalesce(c.icon, ''),
        'names', coalesce((
          select jsonb_object_agg(l.code, t.name)
          from public.acogida_category_translations t
          join public.acogida_languages l on l.id = t.language_id
          where t.category_id = c.id and l.active and l.text_enabled
        ), '{}'::jsonb)
      ) order by c.position, c.slug)
      from public.acogida_categories c where c.active
    ), '[]'::jsonb),
    'locations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.slug, 'categoryId', c.slug, 'featured', p.featured,
        'address', p.address, 'phone', p.phone, 'website', p.website,
        'schedule', p.schedule, 'latitude', p.latitude, 'longitude', p.longitude,
        'imagePath', p.image_path,
        'translations', coalesce((
          select jsonb_object_agg(l.code, jsonb_build_object(
            'name', t.name, 'description', coalesce(t.description, ''), 'status', t.status,
            'directions', t.directions, 'additionalInfo', t.additional_info
          ))
          from public.acogida_location_translations t
          join public.acogida_languages l on l.id = t.language_id
          where t.location_id = p.id and t.status = 'published' and l.active and l.text_enabled
        ), '{}'::jsonb),
        'audios', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', a.id, 'language', l.code, 'title', a.title, 'path', a.file_path
          ) order by a.position, a.id)
          from public.acogida_location_audios a
          join public.acogida_languages l on l.id = a.language_id
          where a.location_id = p.id and a.active and l.active
        ), '[]'::jsonb)
      ) order by p.position, p.slug)
      from public.acogida_locations p
      join public.acogida_categories c on c.id = p.category_id and c.active
      where p.status = 'published'
    ), '[]'::jsonb)
  );
$$;

commit;
