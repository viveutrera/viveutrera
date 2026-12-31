alter table public.element_types
  add column cover_media_asset_id uuid references public.media_assets(id) on delete set null;

create index element_types_cover_media_asset_idx
  on public.element_types (cover_media_asset_id)
  where cover_media_asset_id is not null;

create policy "Public can read active element type covers"
  on public.media_assets for select
  using (
    media_type = 'image'
    and exists (
      select 1 from public.element_types et
      where et.cover_media_asset_id = media_assets.id and et.is_active
    )
  );

create policy "Public can read active element type cover variants"
  on public.media_variants for select
  using (
    exists (
      select 1
      from public.element_types et
      join public.media_assets ma on ma.id = et.cover_media_asset_id
      where ma.id = media_variants.media_asset_id and ma.media_type = 'image' and et.is_active
    )
  );
