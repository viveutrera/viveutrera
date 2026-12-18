-- Ejecutar después de crear push_dispatch_url y push_dispatch_headers en Supabase Vault.
create extension if not exists pg_cron;
create extension if not exists http with schema extensions;

select cron.schedule(
  'viveutrera-web-push',
  '* * * * *',
  $job$
    do $dispatch$
    declare
      dispatch_url text;
      dispatch_headers extensions.http_header[];
      response_status integer;
    begin
      if not exists (
        select 1 from public.push_notifications
        where status in ('scheduled', 'sending') and scheduled_at <= now()
          and (lease_until is null or lease_until <= now())
      ) then
        return;
      end if;

      select decrypted_secret into strict dispatch_url
      from vault.decrypted_secrets where name = 'push_dispatch_url';

      if dispatch_url !~ '^https://[a-z0-9]{20}\.supabase\.co/functions/v1/send-push-notification$' then
        raise exception 'La URL del despachador de avisos no es válida';
      end if;

      select array_agg(extensions.http_header(header.key, header.value)) into dispatch_headers
      from vault.decrypted_secrets secret,
        lateral jsonb_each_text(secret.decrypted_secret::jsonb) header
      where secret.name = 'push_dispatch_headers';

      if dispatch_headers is null then
        raise exception 'Faltan los encabezados del despachador de avisos en Vault';
      end if;

      perform extensions.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS', '5000');
      perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '45000');

      select status into strict response_status
      from extensions.http((
        'POST', dispatch_url, dispatch_headers, 'application/json', '{"action":"dispatch"}'
      )::extensions.http_request);

      if response_status not between 200 and 299 then
        raise exception 'El despachador de avisos devolvió HTTP %', response_status;
      end if;
    end;
    $dispatch$;
  $job$
);

select cron.schedule(
  'viveutrera-web-push-quota-cleanup',
  '17 3 * * *',
  $job$
    delete from public.push_rate_limits where window_start < now() - interval '2 days';
  $job$
);
