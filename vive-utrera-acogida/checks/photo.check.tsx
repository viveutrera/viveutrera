import { afterEach, expect, it, vi } from 'vitest';
import { optimizePhoto, sendPhoto } from '../src/admin/photo';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('redimensiona la foto, reintenta la compresión y entrega únicamente WebP dentro del límite', async () => {
  const close = vi.fn();
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 2880, height: 1440, close }));
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob')
    .mockImplementationOnce((callback) => callback(new Blob([new Uint8Array(260 * 1024)], { type: 'image/webp' })))
    .mockImplementationOnce((callback) => callback(new Blob([new Uint8Array(180 * 1024)], { type: 'image/webp' })));

  const optimized = await optimizePhoto(new File(['png'], 'prueba.png', { type: 'image/png' }));
  expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1440, 720);
  expect(toBlob).toHaveBeenCalledTimes(2);
  expect(optimized.type).toBe('image/webp');
  expect(optimized.size).toBeLessThanOrEqual(250 * 1024);
  expect(close).toHaveBeenCalledOnce();
});

it('envía la sesión, el identificador y la versión anterior al guardar una fotografía', async () => {
  const http = vi.fn().mockResolvedValue({
    ok: true, json: async () => ({ imagePath: '/media/acogida/images/new.webp', cleaned: true }),
  });
  vi.stubGlobal('fetch', http);
  const original = '/media/acogida/images/original.webp';
  const reply = await sendPhoto('session-token', 'uuid', original, new Blob(['webp'], { type: 'image/webp' }));
  const [url, options] = http.mock.calls[0];

  expect(url).toBe('/acogida/api/media.php?action=photo');
  expect(options.headers.Authorization).toBe('Bearer session-token');
  expect(options.body.get('location')).toBe('uuid');
  expect(options.body.get('expected')).toBe(original);
  expect(options.body.get('operation')).toBe('upload');
  expect(options.body.get('image').type).toBe('image/webp');
  expect(reply.cleaned).toBe(true);
});
