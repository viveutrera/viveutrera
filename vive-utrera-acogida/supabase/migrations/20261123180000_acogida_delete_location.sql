begin;

create function public.acogida_delete_location(p_location uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  image_path text;
  audio_paths text[];
begin
  if not public.acogida_is_admin() then
    raise insufficient_privilege using message = 'Esta cuenta no puede eliminar localizaciones.';
  end if;

  select l.image_path into image_path
  from public.acogida_locations l where l.id = p_location for update;
  if not found then
    raise sqlstate 'PT404' using message = 'La localización ya no existe.';
  end if;

  select coalesce(array_agg(locked.file_path), array[]::text[]) into audio_paths
  from (
    select a.file_path from public.acogida_location_audios a
    where a.location_id = p_location order by a.id for update
  ) locked;

  delete from public.acogida_locations where id = p_location;
  return jsonb_build_object('imagePath', image_path, 'audioPaths', audio_paths);
end;
$$;

revoke all on function public.acogida_delete_location(uuid) from public, anon, authenticated;
grant execute on function public.acogida_delete_location(uuid) to authenticated;

update public.acogida_ui_translations t set value = 'Busca un servicio'
from public.acogida_languages l
where t.language_id = l.id and l.code = 'es' and t.key = 'home.search'
  and t.value = 'Buscar un servicio';

commit;
