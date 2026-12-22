import { adminClient } from './api';

type Client = NonNullable<typeof adminClient>;

export interface AudioRow {
  id: string;
  language_id: string;
  title: string;
  description: string | null;
  file_path: string;
  duration_seconds: number;
  file_size: number;
  position: number;
  active: boolean;
  updated_at: string;
}

export const audioSizeWarningBytes = 5_000_000;

export async function readAudios(client: Client, location: string, signal: AbortSignal) {
  const audios: AudioRow[] = [];
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client.from('acogida_location_audios')
      .select('id,language_id,title,description,file_path,duration_seconds,file_size,position,active,updated_at')
      .eq('location_id', location).order('position').order('id')
      .range(offset, offset + pageSize - 1).abortSignal(signal);
    if (error) throw error;
    audios.push(...data);
    if (data.length < pageSize) return audios;
  }
}

export async function sendAudio(
  client: Client, location: string, row: AudioRow | undefined, operation: 'save' | 'remove', form = new FormData(),
) {
  const { data, error } = await client.auth.getSession();
  if (error || !data.session) throw new Error('Vuelve a iniciar sesión para modificar audios.');

  form.set('operation', operation);
  form.set('location', location);
  form.set('id', row?.id ?? '');
  form.set('expected', row?.updated_at ?? '');

  const reply = await fetch(import.meta.env.BASE_URL + 'api/media.php?action=audio', {
    method: 'POST',
    headers: { Authorization: `Bearer ${data.session.access_token}` },
    body: form,
  });
  const result = await reply.json().catch(() => null);
  if (!reply.ok) {
    const message = reply.status === 413 ? 'El alojamiento ha rechazado el tamaño del archivo.' : 'El alojamiento no pudo procesar el audio.';
    throw new Error(result?.error ?? message);
  }
  if (typeof result?.cleaned !== 'boolean'
    || (operation === 'remove' ? result.audio !== null : typeof result.audio?.id !== 'string')) {
    throw new Error('No se pudo confirmar el cambio. Recarga la ficha antes de reintentar.');
  }
  return result as { audio: AudioRow | null; cleaned: boolean };
}

export function formatDuration(seconds: number) {
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
}
