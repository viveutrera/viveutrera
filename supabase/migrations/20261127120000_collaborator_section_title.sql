alter table public.site_translations
  add column if not exists collaborator_section_title text;
