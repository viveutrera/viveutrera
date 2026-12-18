import { base64Key, database, digest, object, pushEndpoint, RequestError, serve, uuid } from '../_shared/push.ts';

serve(async (request, input) => {
  if (!request.headers.get('origin')) throw new RequestError(403, 'Falta el origen de la PWA.');
  const key = uuid(input.device_key);
  const hash = await digest(key);
  const db = database();

  if (input.action === 'unsubscribe') {
    const { error } = await db.from('push_subscriptions')
      .update({ active: false, expired_at: null, updated_at: new Date().toISOString() })
      .eq('device_hash', hash).eq('active', true);
    if (error) throw error;
    return { ok: true };
  }
  if (input.action !== 'subscribe') throw new RequestError(400, 'Acción desconocida.');

  const subscription = object(input.subscription);
  const endpoint = pushEndpoint(subscription.endpoint);
  const keys = object(subscription.keys);
  const publicKey = base64Key(keys.p256dh, 65);
  base64Key(keys.auth, 16);
  // A browser-generated identifier is not trusted as the only limit.
  const limit = await db.rpc('take_push_registration_quota', { p_device: hash });
  if (limit.error?.code === 'P0029') throw new RequestError(429, 'Se ha alcanzado el límite temporal de solicitudes.');
  if (limit.error) throw limit.error;
  try {
    await crypto.subtle.importKey('raw', publicKey, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  } catch {
    throw new RequestError(400, 'Clave pública Web Push inválida.');
  }
  const { data, error } = await db.rpc('register_push_device', {
    p_device: hash, p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth
  });
  if (error?.code === 'P0010') throw new RequestError(410, 'La suscripción ha caducado.');
  if (error) throw error;
  if (!data) throw new RequestError(409, 'No se pudo registrar la suscripción del dispositivo.');
  return { id: data };
});
