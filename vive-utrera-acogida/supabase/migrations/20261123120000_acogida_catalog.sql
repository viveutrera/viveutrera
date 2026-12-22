begin;

create table public.acogida_languages (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code ~ '^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$'),
  name_native text not null,
  name_es text not null,
  icon text,
  active boolean not null default false,
  text_enabled boolean not null default true,
  is_default boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not is_default or (active and text_enabled))
);

create unique index acogida_languages_code_unique on public.acogida_languages (lower(code));
create unique index acogida_languages_one_default on public.acogida_languages (is_default) where is_default;

create table public.acogida_ui_translations (
  id uuid primary key default gen_random_uuid(),
  language_id uuid not null references public.acogida_languages(id) on delete restrict,
  key text not null check (length(btrim(key)) > 0),
  value text not null check (length(btrim(value)) > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  unique (language_id, key)
);

create table public.acogida_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  icon text,
  position integer not null default 0,
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.acogida_category_translations (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.acogida_categories(id) on delete cascade,
  language_id uuid not null references public.acogida_languages(id) on delete restrict,
  name text not null check (length(btrim(name)) > 0),
  description text,
  unique (category_id, language_id)
);

create table public.acogida_locations (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.acogida_categories(id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  address text,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  phone text,
  website text,
  schedule text,
  image_path text check (image_path ~ '^/media/acogida/images/([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.(webp|png|jpg|jpeg)$'),
  featured boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  position integer not null default 0,
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((latitude is null) = (longitude is null))
);

create table public.acogida_location_translations (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.acogida_locations(id) on delete cascade,
  language_id uuid not null references public.acogida_languages(id) on delete restrict,
  name text not null check (length(btrim(name)) > 0),
  description text,
  directions text,
  additional_info text,
  status text not null default 'pending' check (status in ('pending', 'review', 'published')),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  unique (location_id, language_id)
);

create table public.acogida_location_audios (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.acogida_locations(id) on delete cascade,
  language_id uuid not null references public.acogida_languages(id) on delete restrict,
  title text not null check (length(btrim(title)) > 0),
  description text,
  file_path text not null unique check (file_path ~ '^/media/acogida/audio/([A-Za-z0-9_-]+/)+[A-Za-z0-9_-]+\.(mp3|ogg|m4a|wav|webm)$'),
  duration_seconds numeric(9,3) not null check (duration_seconds > 0),
  file_size bigint not null check (file_size > 0),
  mime_type text not null check (mime_type in ('audio/mpeg', 'audio/ogg', 'audio/mp4', 'audio/wav', 'audio/webm')),
  position integer not null default 0,
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index acogida_locations_category_idx on public.acogida_locations (category_id);
create index acogida_category_translations_language_idx on public.acogida_category_translations (language_id);
create index acogida_location_translations_language_idx on public.acogida_location_translations (language_id);
create index acogida_location_audios_location_idx on public.acogida_location_audios (location_id, position);
create index acogida_location_audios_language_idx on public.acogida_location_audios (language_id);

create function public.acogida_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.acogida_set_updated_at() from public, anon, authenticated;

create trigger acogida_update_timestamp before update on public.acogida_languages
for each row execute function public.acogida_set_updated_at();
create trigger acogida_update_timestamp before update on public.acogida_ui_translations
for each row execute function public.acogida_set_updated_at();
create trigger acogida_update_timestamp before update on public.acogida_categories
for each row execute function public.acogida_set_updated_at();
create trigger acogida_update_timestamp before update on public.acogida_locations
for each row execute function public.acogida_set_updated_at();
create trigger acogida_update_timestamp before update on public.acogida_location_translations
for each row execute function public.acogida_set_updated_at();
create trigger acogida_update_timestamp before update on public.acogida_location_audios
for each row execute function public.acogida_set_updated_at();

alter table public.acogida_languages enable row level security;
revoke all on public.acogida_languages from public, anon, authenticated;
grant select (id, code, name_native, name_es, icon, active, text_enabled, is_default, position) on public.acogida_languages to anon, authenticated;
create policy acogida_public_read on public.acogida_languages
for select to anon, authenticated using (
  active
);

alter table public.acogida_ui_translations enable row level security;
revoke all on public.acogida_ui_translations from public, anon, authenticated;
grant select (language_id, key, value) on public.acogida_ui_translations to anon, authenticated;
create policy acogida_public_read on public.acogida_ui_translations
for select to anon, authenticated using (
  exists (select 1 from public.acogida_languages l where l.id = language_id and l.text_enabled)
);

alter table public.acogida_categories enable row level security;
revoke all on public.acogida_categories from public, anon, authenticated;
grant select (id, slug, icon, position, active) on public.acogida_categories to anon, authenticated;
create policy acogida_public_read on public.acogida_categories
for select to anon, authenticated using (
  active
);

alter table public.acogida_category_translations enable row level security;
revoke all on public.acogida_category_translations from public, anon, authenticated;
grant select (category_id, language_id, name, description) on public.acogida_category_translations to anon, authenticated;
create policy acogida_public_read on public.acogida_category_translations
for select to anon, authenticated using (
  exists (select 1 from public.acogida_categories c where c.id = category_id)
  and exists (select 1 from public.acogida_languages l where l.id = language_id and l.text_enabled)
);

alter table public.acogida_locations enable row level security;
revoke all on public.acogida_locations from public, anon, authenticated;
grant select (id, category_id, slug, address, latitude, longitude, phone, website, schedule, image_path, featured, status, position, verified_at) on public.acogida_locations to anon, authenticated;
create policy acogida_public_read on public.acogida_locations
for select to anon, authenticated using (
  status = 'published'
  and exists (select 1 from public.acogida_categories c where c.id = category_id)
);

alter table public.acogida_location_translations enable row level security;
revoke all on public.acogida_location_translations from public, anon, authenticated;
grant select (location_id, language_id, name, description, directions, additional_info, status) on public.acogida_location_translations to anon, authenticated;
create policy acogida_public_read on public.acogida_location_translations
for select to anon, authenticated using (
  status = 'published'
  and exists (select 1 from public.acogida_locations p where p.id = location_id)
  and exists (select 1 from public.acogida_languages l where l.id = language_id and l.text_enabled)
);

alter table public.acogida_location_audios enable row level security;
revoke all on public.acogida_location_audios from public, anon, authenticated;
grant select (id, location_id, language_id, title, description, file_path, duration_seconds, file_size, mime_type, position, active) on public.acogida_location_audios to anon, authenticated;
create policy acogida_public_read on public.acogida_location_audios
for select to anon, authenticated using (
  active
  and exists (select 1 from public.acogida_locations p where p.id = location_id)
  and exists (select 1 from public.acogida_languages l where l.id = language_id)
);

create function public.acogida_public_guide()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'defaultLanguage', (select code from public.acogida_languages where is_default),
    'languages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', l.code,
        'label', case when l.text_enabled then l.name_native else l.name_es end,
        'active', l.active,
        'textEnabled', l.text_enabled
      ) order by l.position, l.code)
      from public.acogida_languages l
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_object_agg(l.code, texts.entries)
      from public.acogida_languages l
      cross join lateral (
        select jsonb_object_agg(t.key, t.value) as entries
        from public.acogida_ui_translations t where t.language_id = l.id
      ) texts
      where texts.entries is not null
    ), '{}'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.slug, 'icon', coalesce(c.icon, ''),
        'names', coalesce((
          select jsonb_object_agg(l.code, t.name)
          from public.acogida_category_translations t
          join public.acogida_languages l on l.id = t.language_id
          where t.category_id = c.id
        ), '{}'::jsonb)
      ) order by c.position, c.slug)
      from public.acogida_categories c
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
          where t.location_id = p.id
        ), '{}'::jsonb),
        'audios', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', a.id, 'language', l.code, 'title', a.title, 'path', a.file_path
          ) order by a.position, a.id)
          from public.acogida_location_audios a
          join public.acogida_languages l on l.id = a.language_id
          where a.location_id = p.id
        ), '[]'::jsonb)
      ) order by p.position, p.slug)
      from public.acogida_locations p
      join public.acogida_categories c on c.id = p.category_id
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.acogida_public_guide() from public, anon, authenticated;
grant execute on function public.acogida_public_guide() to anon, authenticated;

insert into public.acogida_languages (code, name_native, name_es, active, text_enabled, is_default, position)
values
  ('es', 'Español', 'Español', true, true, true, 10),
  ('en', 'English', 'Inglés', true, true, false, 20),
  ('ar', 'العربية', 'Árabe', true, false, false, 30);

insert into public.acogida_ui_translations (language_id, key, value)
select l.id, texts.key, texts.value
from (values
    ('es', 'back', 'Volver a la guía'),
    ('es', 'missing', 'Ficha o categoría no disponible'),
    ('es', 'home.title', 'Encuentra ayuda en Utrera'),
    ('es', 'home.description', 'Consulta servicios de salud, transporte y atención ciudadana. Escucha la información disponible en tu idioma.'),
    ('es', 'home.search', 'Buscar un servicio'),
    ('es', 'home.featured', 'Servicios destacados'),
    ('es', 'home.categories', 'Explorar por categoría'),
    ('es', 'home.results', 'Resultados'),
    ('es', 'home.noResults', 'No se encontraron servicios.'),
    ('es', 'language.select', 'Seleccionar idioma'),
    ('es', 'language.audioOnly', 'solo audio'),
    ('es', 'language.textIn', 'Texto disponible en'),
    ('es', 'audio.listen', 'Escuchar'),
    ('es', 'audio.language', 'Idioma del audio'),
    ('es', 'audio.track', 'Grabación'),
    ('es', 'audio.available', 'Audio disponible'),
    ('es', 'audio.stop', 'Detener'),
    ('es', 'audio.error', 'No se pudo reproducir la grabación.'),
    ('es', 'home.empty', 'Todavía no hay servicios publicados.'),
    ('es', 'location.details', 'Datos del servicio'),
    ('es', 'location.address', 'Dirección'),
    ('es', 'location.phone', 'Llamar'),
    ('es', 'location.website', 'Sitio web'),
    ('es', 'location.schedule', 'Horario'),
    ('es', 'location.map', 'Ver en el mapa'),
    ('es', 'location.directions', 'Cómo llegar'),
    ('es', 'location.additional', 'Información adicional'),
    ('en', 'back', 'Back to the guide'),
    ('en', 'missing', 'Listing or category unavailable'),
    ('en', 'home.title', 'Find help in Utrera'),
    ('en', 'home.description', 'Find health, transport and public services. Listen to information available in your language.'),
    ('en', 'home.search', 'Find a service'),
    ('en', 'home.featured', 'Featured services'),
    ('en', 'home.categories', 'Browse by category'),
    ('en', 'home.results', 'Search results'),
    ('en', 'home.noResults', 'No services found.'),
    ('en', 'language.select', 'Select language'),
    ('en', 'language.audioOnly', 'audio only'),
    ('en', 'language.textIn', 'Text available in'),
    ('en', 'audio.listen', 'Listen'),
    ('en', 'audio.language', 'Audio language'),
    ('en', 'audio.track', 'Recording'),
    ('en', 'audio.available', 'Audio available'),
    ('en', 'audio.stop', 'Stop'),
    ('en', 'audio.error', 'The recording could not be played.'),
    ('en', 'home.empty', 'There are no published services yet.'),
    ('en', 'location.details', 'Service details'),
    ('en', 'location.address', 'Address'),
    ('en', 'location.phone', 'Call'),
    ('en', 'location.website', 'Website'),
    ('en', 'location.schedule', 'Opening hours'),
    ('en', 'location.map', 'View on map'),
    ('en', 'location.directions', 'How to get there'),
    ('en', 'location.additional', 'Additional information')
) as texts (code, key, value)
join public.acogida_languages l on l.code = texts.code;

commit;
