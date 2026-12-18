const vapid = import.meta.env.VITE_PUSH_VAPID_PUBLIC_KEY?.trim() ?? '';
const backend = import.meta.env.VITE_SUPABASE_URL?.replace(/\/+$/, '') ?? '';
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';
const deviceStorage = 'viveutrera.push.device';
const disabledStorage = 'viveutrera.push.disabled';
const syncStorage = 'viveutrera.push.sync';

export function pushSupport() {
  if (!vapid || !backend || !anon || !import.meta.env.PROD || !window.isSecureContext) return 'unavailable';
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installed = matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone;
  if (appleMobile && !installed) return 'install';
  return 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window ? 'supported' : 'unavailable';
}

export function pushOptedOut() {
  return localStorage.getItem(disabledStorage) === '1';
}

export function isPushRegistered() {
  return !pushOptedOut() && Boolean(localStorage.getItem(syncStorage));
}

function forgetSync() {
  localStorage.removeItem(syncStorage);
  window.dispatchEvent(new Event('viveutrera-push-change'));
}

function deviceKey() {
  const saved = localStorage.getItem(deviceStorage);
  if (saved) return saved;
  const key = crypto.randomUUID();
  localStorage.setItem(deviceStorage, key);
  return key;
}

async function register(body: object) {
  const response = await fetch(backend + '/functions/v1/register-push-subscription', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + anon, apikey: anon, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000)
  });
  const result = await response.json() as { id?: string; error?: string };
  if (!response.ok) throw Object.assign(new Error(result.error ?? 'No se pudo actualizar este dispositivo.'), { status: response.status });
  return result.id;
}

function applicationServerKey() {
  return Uint8Array.from(atob(vapid.replace(/-/g, '+').replace(/_/g, '/')), (value) => value.charCodeAt(0));
}

function hasCurrentKey(subscription: PushSubscription) {
  const saved = subscription.options.applicationServerKey;
  const expected = applicationServerKey();
  return !saved || (saved.byteLength === expected.length &&
    new Uint8Array(saved).every((byte, index) => byte === expected[index]));
}

function subscribe(registration: ServiceWorkerRegistration) {
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey() });
}

async function sync(subscription: PushSubscription, force: boolean) {
  const key = deviceKey();
  const data = subscription.toJSON();
  const stamp = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([key, data])));
  const fingerprint = Array.from(new Uint8Array(stamp)).join('.');
  const cached = JSON.parse(localStorage.getItem(syncStorage) ?? 'null') as { id: string; fingerprint: string; time: number } | null;
  if (!force && cached?.fingerprint === fingerprint && Date.now() - cached.time < 86400000) return cached.id;
  const id = await register({ action: 'subscribe', device_key: key, subscription: data });
  if (!id) throw new Error('No se pudo registrar este dispositivo.');
  localStorage.setItem(syncStorage, JSON.stringify({ id, fingerprint, time: Date.now() }));
  window.dispatchEvent(new Event('viveutrera-push-change'));
  return id;
}

let operation: Promise<string> | undefined;

function saveSubscription(registration: ServiceWorkerRegistration, subscription: Promise<PushSubscription>, force: boolean) {
  operation = (async () => {
    const current = await subscription;
    try {
      return await sync(current, force);
    } catch (error) {
      if (!(error instanceof Error) || !('status' in error) || error.status !== 410) throw error;
      await current.unsubscribe();
      return sync(await subscribe(registration), true);
    }
  })().finally(() => { operation = undefined; });
  return operation;
}

// Called inside the click handler. PushManager requests the native permission when needed.
export function activatePush(registration: ServiceWorkerRegistration, current: PushSubscription | null) {
  if (Notification.permission === 'denied') throw new Error('Habilita las notificaciones en los ajustes de este dispositivo.');
  localStorage.removeItem(disabledStorage);
  if (operation) return operation;
  const subscription = current && hasCurrentKey(current)
    ? Promise.resolve(current)
    : current ? current.unsubscribe().then(() => subscribe(registration)) : subscribe(registration);
  return saveSubscription(registration, subscription, true);
}

export async function deactivatePush(registration: ServiceWorkerRegistration) {
  localStorage.setItem(disabledStorage, '1');
  if (operation) await operation.catch(() => undefined);
  const current = await registration.pushManager.getSubscription();
  const results = await Promise.allSettled([
    current?.unsubscribe(),
    register({ action: 'unsubscribe', device_key: deviceKey() })
  ]);
  if (results.every((result) => result.status === 'rejected' || result.value === false)) {
    throw new Error('No se pudo desactivar este dispositivo. Vuelve a intentarlo con conexión.');
  }
  if (results[1].status === 'fulfilled') forgetSync();
}

async function refresh(registration: ServiceWorkerRegistration) {
  if (pushOptedOut() || Notification.permission === 'denied') {
    const key = localStorage.getItem(deviceStorage);
    if (key && localStorage.getItem(syncStorage)) {
      await register({ action: 'unsubscribe', device_key: key });
      forgetSync();
    }
    return;
  }
  if (Notification.permission !== 'granted' || operation) return;

  const current = await registration.pushManager.getSubscription();
  if (operation || pushOptedOut()) return;
  if (current && !hasCurrentKey(current)) await current.unsubscribe();
  if (operation || pushOptedOut()) return;
  await saveSubscription(registration, current && hasCurrentKey(current) ? Promise.resolve(current) : subscribe(registration), false);
}

export function initializeWebPush() {
  if (pushSupport() !== 'supported') return;
  const update = () => {
    if (document.visibilityState === 'hidden' || !navigator.onLine) return;
    void navigator.serviceWorker.getRegistration().then((registration) => {
      if (registration?.active) return refresh(registration);
    }).catch(() => undefined);
  };
  document.addEventListener('visibilitychange', update);
  navigator.serviceWorker.addEventListener('controllerchange', update);
  window.addEventListener('online', update);
  void navigator.serviceWorker.ready.then(update);
}
