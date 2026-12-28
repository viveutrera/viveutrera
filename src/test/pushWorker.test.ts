// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { describe, expect, it, vi } from 'vitest';

const source = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');

function replyWithDisplayMode(standalone: boolean) {
  return vi.fn((_message: unknown, [port]: MessagePort[]) => {
    port.postMessage(standalone);
    port.close();
  });
}

function worker() {
  const handlers: Record<string, (event: unknown) => void> = {};
  const focus = vi.fn(async () => undefined);
  const navigate = vi.fn(async () => ({ focus }));
  const clients = {
    matchAll: vi.fn<() => Promise<Array<{
      url: string;
      navigate: typeof navigate;
      postMessage?: ReturnType<typeof replyWithDisplayMode>;
    }>>>().mockResolvedValue([{ url: 'https://viveutrera.es/guia/en', navigate, postMessage: replyWithDisplayMode(true) }]),
    openWindow: vi.fn(async () => undefined)
  };
  const showNotification = vi.fn<(title: string, options: object) => Promise<void>>().mockResolvedValue(undefined);
  const self = {
    registration: { scope: 'https://viveutrera.es/', showNotification },
    addEventListener: (name: string, handler: (event: unknown) => void) => { handlers[name] = handler; },
    clients
  };
  runInNewContext(source, { self, URL, MessageChannel, setTimeout, clearTimeout });

  function fire(name: string, data: object) {
    return new Promise<void>((resolve, reject) => {
      handlers[name]({ ...data, waitUntil: (promise: Promise<void>) => promise.then(resolve, reject) });
    });
  }
  return { fire, showNotification, clients, navigate, focus };
}

describe('Web Push service worker', () => {
  it('displays the native notification with its existing icon, image, tag and actions', async () => {
    const sw = worker();
    await sw.fire('push', { data: { json: () => ({
      title: 'Nueva ruta', body: 'Visita el centro', notification_id: 'ruta-1',
      image: '/media/routes/centro.jpg', actions: [{ action: 'open-0', title: 'Ver ruta', url: '/rutas/es/centro' }]
    }) } });
    expect(sw.showNotification).toHaveBeenCalledWith('Nueva ruta', expect.objectContaining({
      body: 'Visita el centro', tag: 'ruta-1', icon: 'https://viveutrera.es/brand/pwa-icon-192.png',
      image: 'https://viveutrera.es/media/routes/centro.jpg', actions: [{ action: 'open-0', title: 'Ver ruta' }]
    }));
  });

  it('still shows a notification for malformed JSON', async () => {
    const sw = worker();
    await sw.fire('push', { data: { json: () => { throw new Error('Invalid JSON'); } } });
    expect(sw.showNotification).toHaveBeenCalledWith('Vive Utrera', expect.objectContaining({ body: 'Hay novedades en Vive Utrera.' }));
  });

  it('closes the notification and navigates an existing PWA window to the selected action', async () => {
    const sw = worker();
    const close = vi.fn();
    await sw.fire('notificationclick', {
      action: 'open-0', notification: { close, data: { url: '/guia/es', destinations: { 'open-0': '/rutas/es/centro' } } }
    });
    expect(close).toHaveBeenCalledOnce();
    expect(sw.navigate).toHaveBeenCalledWith('https://viveutrera.es/rutas/es/centro');
    expect(sw.focus).toHaveBeenCalledOnce();
    expect(sw.clients.openWindow).not.toHaveBeenCalled();
  });

  it('prefers the installed PWA even when a browser tab already has the destination', async () => {
    const sw = worker();
    const browserNavigate = vi.fn<typeof sw.navigate>();
    sw.clients.matchAll.mockResolvedValueOnce([
      { url: 'https://viveutrera.es/blog/feria-de-utrera', navigate: browserNavigate, postMessage: replyWithDisplayMode(false) },
      { url: 'https://viveutrera.es/guia/en', navigate: sw.navigate, postMessage: replyWithDisplayMode(true) }
    ]);
    await sw.fire('notificationclick', { notification: { close: vi.fn(), data: { url: '/blog/feria-de-utrera' } } });
    expect(sw.navigate).toHaveBeenCalledWith('https://viveutrera.es/blog/feria-de-utrera');
    expect(browserNavigate).not.toHaveBeenCalled();
    expect(sw.clients.openWindow).not.toHaveBeenCalled();
  });

  it('lets the browser launch the installed app when only browser tabs answer', async () => {
    const sw = worker();
    sw.clients.matchAll.mockResolvedValueOnce([
      { url: 'https://viveutrera.es/guia/en', navigate: sw.navigate, postMessage: replyWithDisplayMode(false) }
    ]);
    await sw.fire('notificationclick', { notification: { close: vi.fn(), data: { url: '/blog/feria-de-utrera' } } });
    expect(sw.clients.openWindow).toHaveBeenCalledWith('https://viveutrera.es/blog/feria-de-utrera');
    expect(sw.navigate).not.toHaveBeenCalled();
  });

  it('opens the individual blog post when the reader taps its notification', async () => {
    const sw = worker();
    sw.clients.matchAll.mockResolvedValueOnce([]);
    await sw.fire('notificationclick', { notification: { close: vi.fn(), data: { url: '/blog/feria-de-utrera' } } });
    expect(sw.clients.openWindow).toHaveBeenCalledWith('https://viveutrera.es/blog/feria-de-utrera');
  });

  it.each(['https://otro.example/', '//otro.example/', '/guia/../admin', '/guia/%2e%2e/admin', '/acogida/'])(
    'opens the public homepage for a disallowed destination %s',
    async (url) => {
      const sw = worker();
      sw.clients.matchAll.mockResolvedValueOnce([]);
      await sw.fire('notificationclick', { notification: { close: vi.fn(), data: { url } } });
      expect(sw.clients.openWindow).toHaveBeenCalledWith('https://viveutrera.es/preview/');
    }
  );

  it('preserves an existing administrative tab when opening a test', async () => {
    const sw = worker();
    sw.clients.matchAll.mockResolvedValueOnce([{ url: 'https://viveutrera.es/admin/notificaciones', navigate: sw.navigate }]);
    await sw.fire('notificationclick', { notification: { close: vi.fn(), data: { url: '/colaboradores' } } });
    expect(sw.navigate).not.toHaveBeenCalled();
    expect(sw.clients.openWindow).toHaveBeenCalledWith('https://viveutrera.es/colaboradores');
  });
});
