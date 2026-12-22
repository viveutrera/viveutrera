begin;

insert into public.acogida_ui_translations (language_id, key, value)
select languages.id, translation.key, translation.value
from (values
    ('es', 'nearby.title', 'Cerca de mí'),
    ('es', 'nearby.locating', 'Buscando tu ubicación…'),
    ('es', 'nearby.none', 'No hay localizaciones con coordenadas disponibles.'),
    ('es', 'nearby.denied', 'Permite el acceso a tu ubicación en los ajustes del navegador y vuelve a intentarlo.'),
    ('es', 'nearby.unavailable', 'No se pudo obtener tu ubicación. Vuelve a intentarlo.'),
    ('es', 'nearby.unsupported', 'Este navegador no ofrece acceso a tu ubicación.'),
    ('es', 'nearby.retry', 'Volver a intentar'),
    ('en', 'nearby.title', 'Near me'),
    ('en', 'nearby.locating', 'Finding your location…'),
    ('en', 'nearby.none', 'There are no locations with coordinates.'),
    ('en', 'nearby.denied', 'Allow location access in your browser settings and try again.'),
    ('en', 'nearby.unavailable', 'Your location could not be found. Try again.'),
    ('en', 'nearby.unsupported', 'This browser does not provide access to your location.'),
    ('en', 'nearby.retry', 'Try again')
) as translation(code, key, value)
join public.acogida_languages languages on languages.code = translation.code
on conflict (language_id, key) do nothing;

commit;
