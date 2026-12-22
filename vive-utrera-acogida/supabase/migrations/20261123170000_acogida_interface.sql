begin;

grant insert (icon), update (icon) on public.acogida_languages to authenticated;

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
        'textEnabled', l.text_enabled,
        'icon', l.icon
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

insert into public.acogida_ui_translations (language_id, key, value)
select l.id, t.key, t.value
from (values
  ('es', 'audio.play', 'Reproducir'),
  ('es', 'audio.pause', 'Pausar'),
  ('es', 'audio.resume', 'Reanudar'),
  ('en', 'audio.play', 'Play'),
  ('en', 'audio.pause', 'Pause'),
  ('en', 'audio.resume', 'Resume')
) t(code, key, value)
join public.acogida_languages l on l.code = t.code
on conflict (language_id, key) do nothing;

commit;
