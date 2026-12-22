begin;

create function public.acogida_change_location_photo(
  p_location uuid,
  p_expected_path text,
  p_new_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_path text;
begin
  if not public.acogida_is_admin() then
    raise insufficient_privilege using message = 'Esta cuenta no puede modificar fotografías.';
  end if;

  if p_new_path is not null and p_new_path !~ (
    '^/media/acogida/images/' || p_location::text || '/[a-f0-9]{32}\.webp$'
  ) then
    raise invalid_parameter_value using message = 'La fotografía no corresponde a esta localización.';
  end if;

  select l.image_path into previous_path
  from public.acogida_locations l where l.id = p_location
  for update;

  if not found then
    raise sqlstate 'PT404' using message = 'La localización no existe.';
  end if;

  if previous_path is distinct from p_expected_path then
    raise sqlstate 'PT409' using message = 'La fotografía ha cambiado. Actualiza la ficha y vuelve a intentarlo.';
  end if;

  if previous_path is distinct from p_new_path then
    update public.acogida_locations set image_path = p_new_path where id = p_location;
  end if;

  return jsonb_build_object('imagePath', p_new_path, 'previousPath', previous_path);
end;
$$;

revoke all on function public.acogida_change_location_photo(uuid, text, text) from public, anon, authenticated;
grant execute on function public.acogida_change_location_photo(uuid, text, text) to authenticated;

commit;
