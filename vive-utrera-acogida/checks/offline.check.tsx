import { webcrypto } from 'node:crypto';
import { IDBFactory } from 'fake-indexeddb';
import { expect, it, vi } from 'vitest';
import sample from '../public/demo/guide.json';
import { type GuideContent } from '../src/content';
import { downloadPack, planDownload } from '../src/offline/download';
import { makeDrafts, offlineGuide } from '../src/offline/model';
import { readAsset, readLibrary, removePack } from '../src/offline/store';

it('instala dos idiomas, comparte las fotos y conserva los paquetes cuando falla una actualización', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('crypto', webcrypto);
  const content = structuredClone(sample) as GuideContent;
  const photo = '/media/acogida/images/example.webp';
  const arabic = '/media/acogida/audio/ar/example.mp3';
  const esAudio = '/acogida/demo/welcome-es.mp3';
  const changed = '/media/acogida/images/updated.webp';
  content.locations[0].imagePath = photo;
  content.locations[0].audios.push({ id: 'arabic', language: 'ar', title: 'Ayuda', path: arabic });
  const fetchMedia = vi.fn(async (url: string, options?: RequestInit) => {
    const image = url.endsWith('.webp');
    return new Response(options?.method === 'HEAD' ? null : new Uint8Array(url === changed ? 2 : 4), {
      headers: {
        'Content-Length': '4',
        'Content-Type': image ? 'image/webp' : 'audio/mpeg',
        ETag: '"original"',
      },
    });
  });
  vi.stubGlobal('fetch', fetchMedia);

  try {
    const all = await makeDrafts(content);
    const es = all.find((item) => item.language.code === 'es')!;
    const ar = all.find((item) => item.language.code === 'ar')!;
    const signal = new AbortController().signal;
    const plan = await planDownload([es, ar], signal);
    expect(plan.files.size).toBe(3);
    expect(plan.bytes).toBeGreaterThan(12);
    await downloadPack(es, plan, undefined, signal, vi.fn());
    await downloadPack(ar, plan, undefined, signal, vi.fn());
    const installed = await readLibrary();
    expect(installed.packs).toHaveLength(2);
    expect(Object.keys(installed.shared)).toEqual([es.sharedKey]);
    expect(fetchMedia.mock.calls.filter(([url, opts]) => url === photo && opts?.method !== 'HEAD')).toHaveLength(1);

    const offline = offlineGuide(installed, 'ar')!;
    expect(offline.code).toBe('ar');
    expect(offline.guide.locations[0].translations.es.name).toBe('Oficina de acogida');
    expect(offline.guide.locations[0].audios.map(({ language }) => language)).toEqual(['ar']);

    content.locations[0].imagePath = changed;
    const revised = (await makeDrafts(content)).find((item) => item.language.code === 'ar')!;
    expect(revised.version).not.toBe(ar.version);
    const broken = await planDownload([revised], signal);
    await expect(downloadPack(revised, broken, ar.version, signal, vi.fn())).rejects.toThrow('manifiesto');
    expect((await readLibrary()).packs.find(({ language }) => language.code === 'ar')?.version).toBe(ar.version);
    expect((await readAsset(arabic))?.bytes).toBe(4);
    expect(await readAsset(changed)).toBeUndefined();

    await removePack('ar');
    expect(await readAsset(arabic)).toBeUndefined();
    expect((await readAsset(photo))?.bytes).toBe(4);
    expect((await readAsset(esAudio))?.bytes).toBe(4);
  } finally {
    vi.unstubAllGlobals();
  }
});
