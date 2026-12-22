# Blog de Vive Utrera

- Administración en `/admin/blog` con el rol de administrador existente. La portada enlaza a `/blog` desde Noticias.
- El título es obligatorio. La imagen principal es opcional, también al publicar.
- El slug se asigna al crear la entrada y se conserva al editar el título. La base de datos impide duplicados.
- La primera publicación fija `published_at`. Pasar a borrador oculta la entrada y conserva la fecha histórica. Si se vuelve a publicar, recupera su posición según esa fecha.
- Varias entradas pueden estar destacadas. La portada muestra una sola, la más reciente entre las destacadas publicadas.
- Tiptap permite párrafos, saltos de línea, negrita, cursiva y enlaces HTTP/HTTPS. DOMPurify limpia el HTML en el cliente y la base de datos rechaza contenido fuera del formato admitido, incluso en escrituras directas a la API de datos.
- La imagen se prepara en el navegador y se sube con la API existente. Los archivos se guardan bajo `media/site/` en SW Hosting. Sus nombres son independientes del título. Las sustituciones y eliminaciones de entradas conservan los archivos previos. El alojamiento multimedia es público por diseño. Las políticas del blog protegen la entrada y su referencia en Supabase.
- El listado público se carga en grupos de 12. Los enlaces a entradas inexistentes o en borrador muestran el mismo estado.

## Puesta en servicio

Aplica únicamente la migración `supabase/migrations/20261218160000_blog_posts.sql` con el procedimiento de migraciones del proyecto antes de publicar el frontend. La implementación no requiere secretos, proveedores ni variables de entorno nuevas.

Compila con `npm run build:sw` y sigue el [procedimiento de SW Hosting](publicacion-sw-hosting.md). Comprueba la apertura directa de `/blog` y de una entrada en el dominio público, además de publicar un borrador de prueba y verificar que desaparezca al devolverlo a borrador.
