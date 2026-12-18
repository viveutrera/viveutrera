# Notificaciones push de Vive Utrera

Los visitantes pueden activar o desactivar los avisos junto a la opción de instalación de la guía. La decisión de permitirlos se toma en el diálogo nativo del navegador. La suscripción se mantiene por dispositivo y por origen web. La administración está en **Administración → Notificaciones** y requiere el rol de administrador existente.

## Preparación

1. Desde la raíz de Vive Utrera, genera un único par VAPID con `npx --yes web-push@3.6.7 generate-vapid-keys`. Guarda la clave privada en el gestor de secretos. Si reemplazas el par, las instalaciones tendrán que renovar su suscripción al volver a abrir la PWA.
2. Genera un secreto aleatorio para Cron y las automatizaciones con `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.
3. En **Supabase → Edge Functions → Secrets**, añade estas variables.

| Variable | Valor |
| --- | --- |
| `PUSH_VAPID_PUBLIC_KEY` | Clave pública VAPID. |
| `PUSH_VAPID_PRIVATE_KEY` | Clave privada VAPID. |
| `PUSH_VAPID_SUBJECT` | Contacto público real, por ejemplo una URI `mailto:` con la dirección de mantenimiento. |
| `PUSH_ALLOWED_ORIGINS` | Orígenes de la PWA separados por comas, por ejemplo `https://viveutrera.es,https://www.viveutrera.es`. Cada valor contiene el esquema y el host, sin rutas ni barras finales. |
| `PUSH_AUTOMATION_SECRET` | Secreto aleatorio del paso 2. |

Supabase suministra a las funciones `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY`. El frontend solo usa `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y `VITE_PUSH_VAPID_PUBLIC_KEY`. Usa en `VITE_SUPABASE_ANON_KEY` la **clave JWT heredada del rol anon** del proyecto. La pasarela mantiene activa la verificación JWT en ambas funciones. Los visitantes usan ese JWT público para registrar el dispositivo y el panel usa el JWT de la sesión administrativa para gestionar los envíos.

Configura `VITE_PUSH_VAPID_PUBLIC_KEY` en el entorno de compilación del hosting y como variable de GitHub Actions si utilizas GitHub Pages. Compila y vuelve a publicar la PWA tras aplicar los cambios del servidor. Para SW Hosting utiliza el flujo existente de `npm run build:sw` y proporciona la clave pública durante la compilación.

## Migración, funciones y Cron

Desde la raíz del proyecto y con una sesión de la CLI autorizada:

`powershell
$PushProjectRef = 'REFERENCIA_DEL_PROYECTO'
supabase login
supabase link --project-ref $PushProjectRef
supabase db push --dry-run
supabase db push
supabase functions deploy register-push-subscription --project-ref $PushProjectRef
supabase functions deploy send-push-notification --project-ref $PushProjectRef
`

Revisa la salida de `db push --dry-run` antes de aplicar cambios. La migración de avisos es [20261218120000_web_push.sql](../supabase/migrations/20261218120000_web_push.sql). Si el proyecto remoto tiene discrepancias en el historial de migraciones, resuélvelas antes de continuar.

En **Supabase Vault**, crea estos dos secretos:

- `push_dispatch_url` contiene la URL HTTPS completa `https://REFERENCIA.supabase.co/functions/v1/send-push-notification`.
- `push_dispatch_headers` contiene un objeto JSON con `Authorization` igual a `Bearer JWT_ANON_HEREDADO` y `x-push-secret` igual al valor de `PUSH_AUTOMATION_SECRET`. Guarda este objeto directamente en Vault.

Ejecuta [push-cron.sql](../supabase/push-cron.sql) en el SQL Editor. Crea un trabajo por minuto para continuar los envíos que estén en cola y una limpieza diaria de cuotas. El trabajo llama a la función mediante la extensión HTTP de Postgres y registra un fallo si la función devuelve un estado HTTP de error. Revisa ambos trabajos en **Cron**. Puedes comprobar el primer envío programado desde el panel y revisar las respuestas y logs de Edge Functions si no cambia de estado.

[Configuración de Edge Functions](https://supabase.com/docs/guides/functions/function-configuration) · [Programación con Supabase Cron y Vault](https://supabase.com/docs/guides/functions/schedule-functions)

## Prueba en un dispositivo

1. Abre la guía publicada por HTTPS. En Android usa Chrome u otro navegador con Web Push. En iPhone o iPad usa iOS o iPadOS 16.4 o posterior y añade la web a la pantalla de inicio. Abre la aplicación desde su icono.
2. En el pie de la guía, pulsa **Activar avisos de Vive Utrera** y concede el permiso. Para revisar el permiso tras denegarlo, usa los ajustes de notificaciones del sistema o del navegador.
3. En ese mismo navegador y con el mismo origen, entra en **Administración → Notificaciones**. Redacta un aviso con destino `/rutas/es` o `/guia/es`. Pulsa **Probar en este dispositivo**. Si aún no tienes permiso y la plataforma admite la solicitud, esa acción también puede pedirlo.
4. Comprueba el aviso del sistema y toca el aviso para verificar el destino. Para probar con el dispositivo bloqueado o con la PWA en segundo plano, programa un envío de prueba dirigido a la suscripción de ese dispositivo mediante la API descrita abajo. Comprueba que llega en segundo plano y que abre la ruta al tocarlo. Obtén el UUID de prueba de `target_subscription_id` en la respuesta de la función al pulsar **Probar en este dispositivo**. Se puede consultar la respuesta en la pestaña Red del navegador.
5. Vuelve al pie de la guía, pulsa **Desactivar avisos** y comprueba que deja de recibir envíos.

Los ajustes del sistema, el modo de concentración y la red pueden retrasar u ocultar un aviso. El historial registra la aceptación por el proveedor push. No obtiene confirmación de visualización. La imagen y los botones de acción dependen del navegador y del sistema operativo. [Requisitos de Web Push en iPhone y iPad](https://webkit.org/blog/13878/)

## Gestión de avisos

El panel permite guardar borradores, editar o eliminar pendientes, probar en el dispositivo actual, programar con la hora local del equipo y reutilizar el contenido de un aviso. Los envíos masivos inmediatos y programados requieren confirmación. Usa rutas públicas de Vive Utrera como `/guia/es`, `/rutas/es` o `/colaboradores`. Si dejas el destino vacío, se abrirá `/preview/`. Para imágenes usa rutas de la PWA bajo `/brand/`, `/media/` o `/images/`.

La función procesa lotes de 30 suscripciones. Un envío grande puede continuar durante varias ejecuciones de Cron. Una respuesta 404 o 410 del proveedor caduca la suscripción. Las caducadas son un subconjunto de las fallidas. Si una ejecución se interrumpe tras reservar un lote, sus resultados quedan **sin confirmar**. No se repite ese lote automáticamente, para evitar que un destinatario reciba el mismo aviso dos veces.

## Llamadas manuales y automatizaciones

Desde un servidor autorizado, llama a `send-push-notification` con un JWT anon heredado en `Authorization: Bearer …` y el secreto de automatización en `x-push-secret`. Una petición con solo la clave pública carece de autorización para enviar avisos. Ejemplo en PowerShell con valores configurados en el entorno de un servidor:

`powershell
$PushHeaders = @{
  Authorization = "Bearer $env:VIVEUTRERA_ANON_JWT"
  'x-push-secret' = $env:VIVEUTRERA_PUSH_SECRET
}
$PushBody = @{
  action = 'send'
  notification_id = 'ruta-centro:publicada:v1'
  title = 'Nueva ruta'
  body = 'Descubre el recorrido por el centro.'
  url = '/rutas/es/centro'
  actions = @(@{ title = 'Ver rutas'; url = '/rutas/es' })
} | ConvertTo-Json -Depth 4
Invoke-RestMethod -Uri $env:VIVEUTRERA_PUSH_URL -Method Post -Headers $PushHeaders -ContentType 'application/json' -Body $PushBody
`

- `action: send` encola el aviso e intenta procesar los primeros lotes inmediatamente. `action: schedule` recibe además `scheduled_at` como fecha ISO 8601 futura con zona horaria. Ambos aceptan opcionalmente `subscription_id` para limitar el envío a una suscripción activa.
- Usa el mismo `notification_id` cada vez que se reintente un evento. Para representar una nueva versión de un evento, asigna un identificador de versión distinto, por ejemplo `ruta:25:publicada:v2`. La clave única evita duplicados aunque se repita la llamada.
- Para un alta o una actualización en Supabase, aplica la regla de publicación en un trigger. Cuando se cumpla, construye el JSON anterior a partir del registro y llama a la función con `net.http_post` y los secretos de Vault. Un Database Webhook también puede llamar a una función adaptadora protegida que convierta su evento `INSERT` o `UPDATE` al formato de aviso. Configura la automatización sobre la tabla de contenido y filtra los cambios que deban generar un aviso.
- El resultado contiene el aviso con su estado y los contadores `recipients`, `accepted`, `failed`, `expired` y `unknown`. En un envío todavía en cola algunos contadores pueden estar incompletos. El historial del panel se actualiza periódicamente.

[Database Webhooks en Supabase](https://supabase.com/docs/guides/database/webhooks) · [Formato y configuración VAPID de web-push](https://www.npmjs.com/package/web-push)
