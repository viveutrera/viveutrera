begin;

grant select (updated_at) on public.acogida_location_audios to authenticated;
create policy acogida_admin_read on public.acogida_location_audios
for select to authenticated using ((select public.acogida_is_admin()));

create function public.acogida_change_location_audio(
  p_location uuid,
  p_audio uuid,
  p_expected_at timestamptz,
  p_operation text,
  p_language uuid,
  p_details jsonb,
  p_new_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous public.acogida_location_audios%rowtype;
  saved public.acogida_location_audios%rowtype;
  language_code text;
  audio_title text := btrim(p_details ->> 'title');
  duration numeric;
  bytes bigint;
begin
  if not public.acogida_is_admin() then
    raise insufficient_privilege using message = 'Esta cuenta no puede modificar audios.';
  end if;
  if p_operation is null or p_operation not in ('save', 'remove') then
    raise invalid_parameter_value using message = 'Operación de audio desconocida.';
  end if;

  if p_audio is not null then
    select a.* into previous from public.acogida_location_audios a
    where a.id = p_audio and a.location_id = p_location for update;
    if not found then
      raise sqlstate 'PT404' using message = 'El audio ya no existe.';
    end if;
    if previous.updated_at is distinct from p_expected_at then
      raise sqlstate 'PT409' using message = 'El audio ha cambiado. Recarga la ficha.';
    end if;
  end if;

  if p_operation = 'remove' then
    if p_audio is null then
      raise invalid_parameter_value using message = 'Selecciona el audio que quieres eliminar.';
    end if;
    delete from public.acogida_location_audios where id = p_audio;
    return jsonb_build_object('audio', null, 'previousPath', previous.file_path);
  end if;

  if audio_title is null or length(audio_title) not between 1 and 160
     or length(coalesce(p_details ->> 'description', '')) > 2000 then
    raise invalid_parameter_value using message = 'Completa el título y revisa la descripción.';
  end if;

  select code into language_code from public.acogida_languages where id = p_language;
  if not found then
    raise invalid_parameter_value using message = 'Selecciona un idioma del catálogo.';
  end if;

  if p_new_path is not null then
    duration := (p_details ->> 'duration')::numeric;
    bytes := (p_details ->> 'bytes')::bigint;
    if p_new_path !~ ('^/media/acogida/audio/' || language_code || '/' || p_location::text || '/[a-f0-9]{32}\.mp3$')
       or duration is null or duration <= 0 or duration > 600
       or bytes is null or bytes <= 0 or bytes > 4800000 then
      raise invalid_parameter_value using message = 'El audio optimizado no es válido.';
    end if;
  elsif p_audio is null or previous.language_id is distinct from p_language then
    raise invalid_parameter_value using message = 'Adjunta una grabación para este idioma.';
  end if;

  if p_audio is null then
    insert into public.acogida_location_audios
      (location_id, language_id, title, description, file_path, duration_seconds, file_size, mime_type, position, active)
    values (p_location, p_language, audio_title, nullif(p_details ->> 'description', ''), p_new_path, duration, bytes,
      'audio/mpeg', coalesce((p_details ->> 'position')::integer, 0), coalesce((p_details ->> 'active')::boolean, false))
    returning * into saved;
  else
    update public.acogida_location_audios set
      language_id = p_language, title = audio_title,
      description = nullif(p_details ->> 'description', ''),
      file_path = coalesce(p_new_path, previous.file_path),
      duration_seconds = coalesce(duration, previous.duration_seconds),
      file_size = coalesce(bytes, previous.file_size),
      mime_type = case when p_new_path is null then previous.mime_type else 'audio/mpeg' end,
      position = coalesce((p_details ->> 'position')::integer, 0),
      active = coalesce((p_details ->> 'active')::boolean, false)
    where id = p_audio returning * into saved;
  end if;

  return jsonb_build_object('audio', to_jsonb(saved), 'previousPath', previous.file_path);
end;
$$;

revoke all on function public.acogida_change_location_audio(uuid, uuid, timestamptz, text, uuid, jsonb, text)
from public, anon, authenticated;
grant execute on function public.acogida_change_location_audio(uuid, uuid, timestamptz, text, uuid, jsonb, text)
to authenticated;

commit;
