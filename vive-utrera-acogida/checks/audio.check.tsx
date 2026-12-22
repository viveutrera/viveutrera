import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { LocationAudios } from '../src/admin/LocationAudios';
import { sendAudio, type AudioRow } from '../src/admin/audio';

const mocks = vi.hoisted(() => ({ readAudios: vi.fn() }));
vi.mock('../src/admin/audio', async (load) => ({ ...await load<typeof import('../src/admin/audio')>(), ...mocks }));
vi.mock('../src/admin/api', () => ({ errorMessage: (error: Error) => error.message }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

type Client = ComponentProps<typeof LocationAudios>['client'];
const row: AudioRow = {
  id: 'track', language_id: 'ar', title: 'Bienvenida', description: null, file_path: '/media/acogida/audio/sample.mp3',
  duration_seconds: 61, file_size: 480000, position: 1, active: true, updated_at: '2026-11-23T11:45:00+00:00',
};
const languages = [{id: 'es', name_es: 'Español', text_enabled: true}, {id: 'ar', name_es: 'Árabe', text_enabled: false}];

it('permite elegir árabe para el audio y exige un archivo al cambiar el idioma de una grabación', async () => {
  mocks.readAudios.mockResolvedValue([row]);
  render(<LocationAudios client={{} as Client} location="place" languages={languages} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar audio' }));
  const language = screen.getByRole('combobox', { name: 'Idioma' }) as HTMLSelectElement;
  expect(language.value).toBe('ar');
  expect(within(language).getByRole('option', { name: 'Árabe' })).toBeTruthy();
  fireEvent.change(language, {target: {value: 'es'}});
  fireEvent.submit(screen.getByRole('form', { name: 'Editar grabación' }));
  expect(screen.getByRole('alert').textContent).toContain('Selecciona una grabación');
});

it('envía la sesión y la versión de la pista al eliminarla', async () => {
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ audio: null, cleaned: true }) });
  vi.stubGlobal('fetch', request);
  const client = { auth: { getSession: async () => ({ data: { session: { access_token: 'test-token' } } }) } } as unknown as Client;
  await sendAudio(client, 'location', row, 'remove');
  const [url, params] = request.mock.calls[0];
  expect(url).toBe('/acogida/api/media.php?action=audio');
  expect(params.headers.Authorization).toBe('Bearer test-token');
  expect(params.body.get('operation')).toBe('remove');
  expect(params.body.get('id')).toBe('track');
  expect(params.body.get('expected')).toBe(row.updated_at);
});


it('avisa al superar 5 MB y permite enviar el MP3', async () => {
  mocks.readAudios.mockResolvedValue([]);
  class AudioURL extends URL {
    static createObjectURL() { return 'blob:audio-test'; }
    static revokeObjectURL() { /* test */ }
  }
  vi.stubGlobal('URL', AudioURL);
  const request = vi.fn().mockResolvedValue({
    ok: true, json: async () => ({ audio: { ...row, file_size: 5_000_001 }, cleaned: true }),
  });
  vi.stubGlobal('fetch', request);
  const client = { auth: { getSession: async () => ({ data: { session: { access_token: 'test-token' } } }) } } as unknown as Client;
  render(<LocationAudios client={client} location="place" languages={languages} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Nuevo audio' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Idioma' }), { target: { value: 'ar' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Título' }), { target: { value: 'Bienvenida' } });
  const file = new File([new Uint8Array(5_000_001)], 'prueba.mp3', { type: 'audio/mpeg' });
  fireEvent.change(screen.getByLabelText('Archivo de audio'), { target: { files: [file] } });

  expect(screen.getByRole('status').textContent).toContain('pesa más de 5 MB');
  fireEvent.submit(screen.getByRole('form', { name: 'Nueva grabación' }));
  await screen.findByText('Audio guardado.');
  expect(request.mock.calls[0][1].body.get('audio').size).toBe(5_000_001);
});

it('muestra el audio seleccionado y solo lo elimina tras confirmar en su ficha', async () => {
  const second = { ...row, id: 'track-2', title: 'Llegada', description: 'Indicaciones de llegada' };
  mocks.readAudios.mockResolvedValue([row, second]);
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ audio: null, cleaned: true }) });
  vi.stubGlobal('fetch', request);
  const client = { auth: { getSession: async () => ({ data: { session: { access_token: 'test-token' } } }) } } as unknown as Client;
  render(<LocationAudios client={client} location="place" languages={languages} />);

  const table = within(await screen.findByRole('table'));
  expect(table.queryByRole('columnheader', { name: 'Acciones' })).toBeNull();
  fireEvent.click(table.getByRole('button', { name: 'Llegada' }));
  expect(screen.getByText('Indicaciones de llegada')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Eliminar audio' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Editar audio' }));
  const form = within(screen.getByRole('form', { name: 'Editar grabación' }));
  fireEvent.click(form.getByRole('button', { name: 'Eliminar audio' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Eliminar audio' }));
  expect(dialog.getByText(/«Llegada»/)).toBeTruthy();
  fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(form.getByRole('button', { name: 'Eliminar audio' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar audio' }));
  await screen.findByText('Audio eliminado.');
  expect(request.mock.calls[0][1].body.get('operation')).toBe('remove');
  expect(request.mock.calls[0][1].body.get('id')).toBe(second.id);
});
