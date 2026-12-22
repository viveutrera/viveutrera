begin;

create function public.acogida_delete_catalog_entry(p_section text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  default_language boolean;
begin
  if not public.acogida_is_admin() then
    raise insufficient_privilege;
  end if;

  case p_section
    when 'categories' then
      begin
        delete from public.acogida_categories where id = p_id;
      exception when foreign_key_violation then
        raise sqlstate 'PT409' using message = 'Esta categoría tiene localizaciones asignadas. Muévelas a otra categoría antes de eliminarla.';
      end;
    when 'languages' then
      select is_default into default_language
      from public.acogida_languages where id = p_id for update;

      if default_language then
        raise sqlstate 'PT409' using message = 'El idioma predeterminado de la guía debe conservarse.';
      end if;
      if exists (select 1 from public.acogida_location_audios where language_id = p_id) then
        raise sqlstate 'PT409' using message = 'Este idioma tiene audios asociados. Elimínalos desde sus localizaciones antes de borrar el idioma.';
      end if;

      delete from public.acogida_location_translations where language_id = p_id;
      delete from public.acogida_category_translations where language_id = p_id;
      delete from public.acogida_ui_translations where language_id = p_id;
      delete from public.acogida_languages where id = p_id;
    when 'location_translations' then
      delete from public.acogida_location_translations where id = p_id;
    when 'category_translations' then
      delete from public.acogida_category_translations where id = p_id;
    else
      raise sqlstate 'PT400' using message = 'Este tipo de registro no admite el borrado.';
  end case;

  if not found then
    raise sqlstate 'PT404' using message = 'El registro ya no existe.';
  end if;
end;
$$;

revoke all on function public.acogida_delete_catalog_entry(text, uuid) from public, anon, authenticated;
grant execute on function public.acogida_delete_catalog_entry(text, uuid) to authenticated;

commit;
