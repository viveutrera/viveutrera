import { webcrypto } from 'node:crypto';
import { IDBFactory } from 'fake-indexeddb';
import { expect, it, vi } from 'vitest';
import sample from '../public/demo/guide.json';
import type { GuideContent } from '../src/content';
import { downloadPack, planDownload } from '../src/offline/download';
import { makeDrafts, offlineGuide } from '../src/offline/model';
import { discardDownload, readAsset, readLibrary } from '../src/offline/store';

it('conserva un paquete de la versión anterior y reanuda solo los archivos pendientes', async () => {
  const factory = new IDBFactory();
  vi.stubGlobal('indexedDB', factory);
  vi.stubGlobal('crypto', webcrypto);
  const content = structuredClone(sample) as GuideContent;
  const oldContent = { ...content, locations: content.locations.map((location) => ({ ...location, audios: [] })) };
  const old = (await makeDrafts(oldContent)).find(({ language }) => language.code === 'en')!;
  const { shared, ...legacyFields } = old;

  await new Promise<void>((resolve, reject) => {
    const request = factory.open('vive-utrera-acogida-offline', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('packs', { keyPath: 'language.code' });
      db.createObjectStore('shared', { keyPath: 'key' });
      db.createObjectStore('assets', { keyPath: 'path' });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(['packs', 'shared'], 'readwrite');
      tx.objectStore('packs').put({ ...legacyFields, installedAt: 100, resources: [] });
      tx.objectStore('shared').put({ key: old.sharedKey, data: shared });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  });

  const image = '/media/acogida/images/retained.webp';
  const audio = '/acogida/demo/welcome-es.mp3';
  content.locations[0].imagePath = image;
  const api = vi.fn(async (path: string, options?: RequestInit) =>
    new Response(options?.method === 'HEAD' ? null : new Uint8Array(4), {
      headers: { 'Content-Length': '4', 'Content-Type': path.endsWith('.webp') ? 'image/webp' : 'audio/mpeg' },
    }),
  );
  vi.stubGlobal('fetch', api);

  try {
    const upgraded = await readLibrary();
    expect(upgraded).toMatchObject({ pending: [], packs: [{ version: old.version, installedAt: 100 }] });
    expect(offlineGuide(upgraded, 'en')?.guide.locations[0].translations.en.name).toBe('Welcome office');

    const all = await makeDrafts(content);
    const spanish = all.find(({ language }) => language.code === 'es')!;
    const pause = new AbortController();
    const first = await planDownload([spanish], pause.signal);
    await expect(downloadPack(spanish, first, undefined, pause.signal, (done) => {
      if (done === 1) pause.abort();
    })).rejects.toMatchObject({ name: 'AbortError' });
    const interrupted = await readLibrary();
    expect(interrupted.packs).toHaveLength(1);
    expect(interrupted.pending[0].downloaded.map(({ path }) => path)).toEqual([audio]);

    const signal = new AbortController().signal;
    const resumed = await planDownload([spanish], signal);
    expect(resumed.bytes).toBe(first.bytes - 4);
    await downloadPack(spanish, resumed, undefined, signal, vi.fn());
    expect(api.mock.calls.filter(([path, options]) => path === audio && options?.method !== 'HEAD')).toHaveLength(1);
    expect((await readLibrary()).pending).toHaveLength(0);

    const english = all.find(({ language }) => language.code === 'en')!;
    const stopUpdate = new AbortController();
    const englishPlan = await planDownload([english], stopUpdate.signal);
    await expect(downloadPack(english, englishPlan, old.version, stopUpdate.signal, (done) => {
      if (done === 1) stopUpdate.abort();
    })).rejects.toMatchObject({ name: 'AbortError' });
    expect((await readLibrary()).pending[0].downloaded).toHaveLength(1);

    await discardDownload('en');
    const discarded = await readLibrary();
    expect(discarded.pending).toHaveLength(0);
    expect(discarded.packs.find((pack) => pack.language.code === 'en')?.version).toBe(old.version);
    expect(await readAsset('/acogida/demo/welcome-en.mp3')).toBeUndefined();
    expect((await readAsset(image))?.bytes).toBe(4);
  } finally {
    vi.unstubAllGlobals();
  }
});
