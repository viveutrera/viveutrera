import webPush from 'npm:web-push@3.6.7';
import { assertAdmin, database, env, field, fromAutomation, notification, pushEndpoint, quota, RequestError, serve, uuid } from '../_shared/push.ts';

const resultColumns = 'id,event_key,title,body,url,image,icon,actions,status,target_subscription_id,created_at,scheduled_at,started_at,sent_at,recipients,accepted,failed,expired,unknown';
const batchSize = 30;
const parallelism = 10;
type Database = ReturnType<typeof database>;
type Vapid = { subject: string; publicKey: string; privateKey: string };
type Subscription = { id: string; endpoint: string; p256dh: string; auth: string; updated_at: string };
type PushJob = ReturnType<typeof notification> & { id: string };
type Claim = { done: true; id: string } | { job: PushJob; batch: Subscription[]; lease: string };
type Outcome = 'accepted' | 'failed' | 'expired';

function vapidDetails(): Vapid {
  const subject = env('PUSH_VAPID_SUBJECT');
  const publicKey = env('PUSH_VAPID_PUBLIC_KEY');
  const privateKey = env('PUSH_VAPID_PRIVATE_KEY');
  webPush.setVapidDetails(subject, publicKey, privateKey);
  return { subject, publicKey, privateKey };
}

async function send(db: Database, subscription: Subscription, payload: string, vapid: Vapid, topic: string): Promise<Outcome> {
  try {
    const endpoint = pushEndpoint(subscription.endpoint);
    const details = webPush.generateRequestDetails(
      { endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
      payload,
      { TTL: 86400, urgency: 'normal', contentEncoding: 'aes128gcm', vapidDetails: vapid, topic }
    );
    const headers = new Headers();
    for (const [key, value] of Object.entries(details.headers)) {
      if (key.toLowerCase() !== 'content-length') headers.set(key, String(value));
    }
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: Uint8Array.from(details.body),
      redirect: 'error',
      signal: AbortSignal.timeout(4000)
    });
    response.body?.cancel().catch(() => undefined);
    if (response.ok) return 'accepted';
    if (response.status !== 404 && response.status !== 410) return 'failed';

    const { error } = await db.from('push_subscriptions')
      .update({ active: false, expired_at: new Date().toISOString() })
      .eq('id', subscription.id).eq('endpoint', subscription.endpoint).eq('updated_at', subscription.updated_at);
    if (error) console.error('No se pudo marcar una suscripción como caducada.');
    return 'expired';
  } catch {
    return 'failed';
  }
}

async function dispatch(db: Database, vapid: Vapid, id: string | null, maxBatches: number) {
  const started = Date.now();
  const touched = new Set<string>();
  for (let index = 0; index < maxBatches; index++) {
    if (index && Date.now() - started > 8000) break;
    const { data, error } = await db.rpc('claim_push_batch', { p_id: id });
    if (error) throw error;
    if (!data) break;
    const claim = data as Claim;
    if ('done' in claim) {
      touched.add(claim.id);
      if (id) break;
      continue;
    }

    const { job, batch, lease } = claim;
    touched.add(job.id);
    const payload = JSON.stringify({
      title: job.title, body: job.body, icon: job.icon, image: job.image, url: job.url,
      actions: job.actions, notification_id: job.id
    });
    const topic = job.id.replace(/-/g, '');
    const outcomes: Outcome[] = [];
    for (let offset = 0; offset < batch.length; offset += parallelism) {
      outcomes.push(...await Promise.all(batch.slice(offset, offset + parallelism)
        .map((subscription) => send(db, subscription, payload, vapid, topic))));
    }

    const accepted = outcomes.filter((outcome) => outcome === 'accepted').length;
    const expired = outcomes.filter((outcome) => outcome === 'expired').length;
    const complete = await db.rpc('complete_push_batch', {
      p_id: job.id, p_lease: lease, p_accepted: accepted, p_failed: outcomes.length - accepted, p_expired: expired
    });
    if (complete.error || !complete.data) throw complete.error ?? new Error('Batch lease lost');
    if (id && batch.length < batchSize) break;
  }
  return [...touched];
}

function schedule(value: unknown) {
  if (typeof value !== 'string' || value.length > 40 ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(value)) {
    throw new RequestError(400, 'Indica una fecha y hora con zona horaria.');
  }
  const time = Date.parse(value);
  if (!Number.isFinite(time) || time <= Date.now()) throw new RequestError(400, 'La fecha de envío debe ser futura.');
  return new Date(time).toISOString();
}

async function findJob(db: Database, id: string) {
  const { data, error } = await db.from('push_notifications').select(resultColumns).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

serve(async (request, input) => {
  const automation = fromAutomation(request);
  if (!automation) await assertAdmin(request);
  const action = input.action ?? 'send';
  if (automation && action !== 'send' && action !== 'schedule' && action !== 'dispatch') {
    throw new RequestError(403, 'Acción reservada al panel administrativo.');
  }
  const db = database();

  if (action === 'list') {
    const page = input.page ?? 0;
    if (typeof page !== 'number' || !Number.isInteger(page) || page < 0 || page > 10000) {
      throw new RequestError(400, 'Página inválida.');
    }
    const [stats, history] = await Promise.all([
      db.rpc('push_subscription_counts'),
      db.from('push_notifications').select(resultColumns, { count: 'exact' }).neq('status', 'cancelled')
        .order('created_at', { ascending: false }).order('id').range(page * 25, page * 25 + 24)
    ]);
    if (stats.error || history.error) throw stats.error ?? history.error;
    return { stats: stats.data, history: history.data, total: history.count };
  }

  if (action === 'delete') {
    const { data, error } = await db.from('push_notifications').update({ status: 'cancelled' })
      .eq('id', uuid(input.id)).in('status', ['draft', 'scheduled']).select('id').maybeSingle();
    if (error) throw error;
    if (!data) throw new RequestError(409, 'El aviso ya no está pendiente.');
    return { ok: true };
  }

  if (action === 'dispatch') {
    await quota(db, 'dispatch', 20, 1);
    const ids = await dispatch(db, vapidDetails(), null, 3);
    const jobs = await Promise.all(ids.map((id) => findJob(db, id)));
    return { jobs };
  }

  if (action !== 'draft' && action !== 'schedule' && action !== 'send' && action !== 'test') {
    throw new RequestError(400, 'Acción desconocida.');
  }
  const eventKey = field(input.notification_id, 160, 'identificador del evento', automation);
  if (eventKey && !/^[a-zA-Z0-9._:-]+$/.test(eventKey)) throw new RequestError(400, 'Identificador de evento inválido.');
  const id = input.id === undefined ? crypto.randomUUID() : uuid(input.id);
  const job = await findJob(db, id);
  if (job && (eventKey || job.event_key || job.status === 'cancelled' || !['draft', 'scheduled'].includes(job.status))) {
    return { job };
  }
  if (eventKey) {
    const previous = await db.from('push_notifications').select(resultColumns).eq('event_key', eventKey).maybeSingle();
    if (previous.error) throw previous.error;
    if (previous.data) return { job: previous.data };
  }

  const target = action === 'test' || input.subscription_id !== undefined ? uuid(input.subscription_id) : null;
  if (target && action !== 'draft') {
    const { data, error } = await db.from('push_subscriptions').select('id').eq('id', target).eq('active', true).maybeSingle();
    if (error) throw error;
    if (!data) throw new RequestError(404, 'La suscripción de prueba no está activa.');
  }
  const content = notification(input);
  const vapid = action === 'draft' ? null : vapidDetails();
  const scheduledAt = action === 'schedule' ? schedule(input.scheduled_at) : new Date().toISOString();
  const values = {
    ...content, status: action === 'draft' ? 'draft' : 'scheduled',
    scheduled_at: action === 'draft' ? null : scheduledAt, target_subscription_id: target
  };
  if (action !== 'draft') await quota(db, target ? 'targeted' : 'broadcast', target ? 40 : 20, 60);

  const saved = job
    ? await db.from('push_notifications').update(values).eq('id', id)
      .or('status.eq.draft,and(status.eq.scheduled,scheduled_at.gt.' + new Date().toISOString() + ')').is('event_key', null).select('id').maybeSingle()
    : await db.from('push_notifications').insert({ ...values, id, event_key: eventKey }).select('id').single();

  if (saved.error?.code === '23505') {
    const existing = eventKey
      ? await db.from('push_notifications').select(resultColumns).eq('event_key', eventKey).maybeSingle()
      : { data: await findJob(db, id), error: null };
    if (existing.data) return { job: existing.data };
  }
  if (saved.error) throw saved.error;
  if (!saved.data) throw new RequestError(409, 'El aviso cambió. Actualiza el historial.');

  if ((action === 'send' || action === 'test') && vapid) await dispatch(db, vapid, id, 3);
  return { job: await findJob(db, id) };
});
