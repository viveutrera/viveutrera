# Vive Utrera Acogida

Primera versión local de la guía ciudadana. Las fichas y el audio de muestra son datos de demostración.

```powershell
npm ci
npm run dev
npm test
npm run build
npm run preview
```

Vite sirve la guía en `/acogida/` y la pantalla de administración en
`/acogida/admin/`. El service worker se genera al compilar y se comprueba con
`npm run preview`. Precarga únicamente los recursos de interfaz y los iconos.
Las fichas y el audio necesitan conexión para la primera descarga por idioma.

El contenido de prueba está en `public/demo`. El árabe está disponible como
preferencia solo de audio. Cuando falten textos escritos en el idioma elegido,
la interfaz y la ficha recurren al idioma predeterminado del catálogo. El
selector de audio de cada ficha muestra los idiomas con grabaciones disponibles.

La compilación genera una distribución propia en `dist`. Su destino previsto
es el directorio web `/acogida/` en SW Hosting. Antes de publicar, reemplazar
los datos de demostración, comprobar el aislamiento del service worker y
verificar las respuestas directas de `/acogida/` y `/acogida/admin/`. El destino
previsto para las grabaciones y fotografías gestionadas es `/media/acogida/`.



## Lectura desde Supabase

La migración [acogida_catalog.sql](supabase/migrations/20261123120000_acogida_catalog.sql)
crea las tablas del catálogo, sus permisos de solo lectura pública y la función
`acogida_public_guide`. Inicializa español, inglés y árabe solo para audio. El
proyecto de Supabase debe recibir esta migración antes de activar la lectura
remota. Las fichas de demostración no se insertan en la base de datos.

Copia `.env.example` a `.env.local` dentro de Acogida. Configura
`VITE_ACOGIDA_SUPABASE_URL` y `VITE_ACOGIDA_SUPABASE_PUBLIC_KEY` con la URL
del proyecto y su clave pública publishable o anon. Ejecuta de nuevo
`npm run build` para incorporarlas a la compilación. Las claves secretas y
`service_role` deben quedar fuera del frontend.

La aplicación usa la demostración con ambas variables vacías. Con las dos
variables configuradas carga el catálogo publicado. Si la consulta falla,
muestra un error recuperable. El primer catálogo remoto aparece vacío hasta
que se publiquen categorías y localizaciones reales desde Supabase.

## Administración

Aplica la migración [acogida_admin.sql](supabase/migrations/20261123130000_acogida_admin.sql)
después de la migración del catálogo. Añade administración y auditoría sobre
Acogida. Las cuentas de Vive Utrera necesitan una asignación propia en Acogida.

Para habilitar la primera cuenta, usa el correo de un usuario que ya exista
en **Authentication → Users** del proyecto. Ejecuta esto una vez en el SQL
Editor, sustituyendo el correo de ejemplo, y revisa que devuelve una fila.

```sql
insert into public.acogida_admins (user_id, role)
select id, 'superadmin'
from auth.users
where lower(email) = lower('correo-de-la-cuenta@ejemplo.es')
returning user_id, role, active;
```

Entra en `/acogida/admin/` con el correo y la contraseña de esa cuenta.
Crea una categoría y su texto, añade una localización y publica tanto la ficha
como su traducción escrita. El historial muestra los cambios con la
cuenta que los hizo. Por ahora, el alta y la desactivación de administradores
se realizan desde Supabase.

Los listados se muestran en tablas de diez registros por página. Abre una
ficha de localización seleccionando su fila. Pulsa «Editar registro» en el detalle o utiliza «Nuevo registro»
para crear una. Las coordenadas se pegan juntas en «Latitud y longitud»,
por ejemplo '37.1763739338085, -5.784843619037251'. Guarda los dos valores
en blanco dejando ese campo vacío.

### Archivos para SW Hosting

Después de compilar con las variables de Supabase en `.env.local`, sube el
contenido de `dist/` a `/datos/web/acogida/`. Sube primero `assets/` completos
y después `admin/index.html`, `index.html` y `sw.js`. Conserva los recursos
antiguos durante el cambio para permitir que las pestañas abiertas se actualicen.
Las migraciones se ejecutan en Supabase. El `sw.js` de la raíz de Vive Utrera
no forma parte de esta actualización.

## Fotografías en SW Hosting

Aplica [acogida_photos.sql](supabase/migrations/20261123140000_acogida_photos.sql)
después de las migraciones de catálogo y administración. Crea por FTP
`/datos/web/media/acogida/` y coloca allí
[`.htaccess`](sw-hosting/media-root/.htaccess). La carpeta debe permitir
escritura a PHP. Sube la carpeta `dist/api/` (incluido su `.htaccess`) a
`/datos/web/acogida/api/` y verifica
`https://viveutrera.es/acogida/api/media.php?action=health`. Debe responder
`"ok": true`. El frontend y el endpoint se compilan con la configuración
pública de Supabase de `.env.local`; no hace falta editar los PHP generados.

En la tarjeta «Fotografía» de una localización, pulsa «Nueva fotografía» o «Editar fotografía». Selecciona JPEG, PNG o WebP y revisa la
vista previa. El navegador limita la fotografía a 1440 píxeles por lado y
250 KiB antes de subirla. «Guardar fotografía», «Sustituir fotografía» y
«Eliminar fotografía» aplican cambios propios de la foto. El resto de la ficha
se guarda con su botón habitual.

Los archivos quedan bajo `/media/acogida/images/<id-de-localización>/`.
El endpoint usa un nombre nuevo al sustituir la foto y retira el anterior
tras confirmar el cambio en Supabase. Si no se confirma la operación,
recarga la ficha antes de reintentar.

## Audios de localizaciones

Aplica [acogida_audio.sql](supabase/migrations/20261123150000_acogida_audio.sql)
después de la migración de fotografías. En `/datos/web/acogida/api/` sube
`audio.php`, `.htaccess` y `.user.ini` de `dist/api/` antes de reemplazar
`media.php`. El diagnóstico del endpoint añade el campo `audio`. El valor
`ffmpeg` indica que PHP encuentra un ejecutable en el alojamiento. El valor
`mp3` indica que puedes subir cualquier MP3 válido directamente.

En la tarjeta «Audios» de una localización, pulsa «Nuevo audio».
Elige el idioma, completa el título y previsualiza el archivo antes de
guardarlo. Una localización puede tener varias grabaciones en un idioma,
incluido el árabe. Para cambiar el idioma de una pista, adjunta la grabación
que corresponde al nuevo idioma. El estado «Activo en la guía» controla su
visibilidad cuando la ficha está publicada y su idioma está activo.

Aplica también la [migración de compatibilidad de MP3](supabase/migrations/20261123160000_acogida_audio_compatibility.sql).
Para un MP3 válido se conserva la codificación original. A partir de más de
5 MB, el formulario avisa sobre el tamaño y permite continuar. El endpoint
mantiene el tope de subida de 20 MiB de esta instalación. Cuando necesites
convertir otro formato a MP3, puedes hacerlo en tu equipo con este comando.

```powershell
ffmpeg -i "original.wav" -map 0:a:0 -map_metadata -1 -ac 1 -ar 24000 -c:a libmp3lame -b:a 64k -write_xing 0 "acogida.mp3"
```

Los MP3 generados se guardan en `/media/acogida/audio/<idioma>/<id-de-localización>/`.
PHP crea las subcarpetas y conserva un nombre distinto al sustituir archivos.
Si Nginx aplica un límite de subida menor que PHP, usa un MP3 ya optimizado
o consulta el límite configurado en SW Hosting.

## Descargas por idioma

Desde «Sin conexión» selecciona los idiomas que quieras guardar, consulta
el tamaño estimado y confirma la descarga. Los paquetes comparten los datos
comunes y las fotos; cada uno contiene los audios del idioma elegido. Cuando
falta texto en ese idioma, se incluye la alternativa en español. Los paquetes
se guardan en el dispositivo y se pueden actualizar o eliminar individualmente.
Cuando se publica una versión nueva, «Sin conexión» avisa al volver a abrir
la aplicación con acceso a Internet. Una descarga fallida conserva la versión
anterior que ya estaba disponible.

Para probar la aplicación compilada, ábrela con conexión y visita «Sin
conexión». Descarga un idioma con una ficha que tenga audio, activa el modo
avión, recarga la aplicación y prueba la ficha y el audio. Si el navegador
libera el almacenamiento del sitio, vuelve a descargar los paquetes. Las
indicaciones escritas están disponibles con el paquete. El enlace al mapa
abre Google Maps.


Si se interrumpe una descarga, «Sin conexión» conserva los archivos
completos. Selecciona el idioma pendiente, calcula el tamaño restante y
pulsa «Continuar descarga». «Descartar descarga pendiente» libera los
archivos parciales y conserva cualquier versión que ya estuviera instalada.
La guía comprueba las actualizaciones al recuperar la conexión, al volver a
la ventana o al pulsar «Comprobar cambios».


## Panel principal y controles de reproducción

Aplica [acogida_interface.sql](supabase/migrations/20261123170000_acogida_interface.sql)
antes de desplegar esta versión. Añade los permisos para editar el símbolo
de cada idioma e inicializa los textos de reproducción, pausa y reanudación.

El «Panel principal» resume la cobertura por idioma sobre localizaciones
publicadas y en borrador. Usa «Ver» para consultar las fichas de un idioma,
filtra las traducciones y las pistas que faltan y abre una ficha directamente.
Los idiomas solo de audio aparecen sin indicadores de traducción.

En «Idiomas» puedes añadir un símbolo o emoji desde el campo «Símbolo o
emoji». Se muestra junto al nombre en el selector público, el selector de
audio y «Sin conexión».
