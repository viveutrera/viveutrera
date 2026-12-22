import { createClient } from '@supabase/supabase-js';
import { translationIndexes, translationSection, translationTargets, type TranslationTarget } from './translations';
import type { ActiveAudio } from './coverage';
import { sections, type Catalog, type CatalogRow, type FieldValue, type RemovableSection, type Section } from './catalog';

const url = import.meta.env.VITE_ACOGIDA_SUPABASE_URL?.trim();
const apiKey = import.meta.env.VITE_ACOGIDA_SUPABASE_PUBLIC_KEY?.trim();

export const adminClient = url && apiKey ? createClient(url, apiKey, {
  auth: { storageKey: 'vive-utrera-acogida-admin-auth', detectSessionInUrl: false },
}) : null;

type Client = NonNullable<typeof adminClient>;

async function readRows(client: Client, key: Section['key'], columns: string, signal: AbortSignal,
  filter?: { field: string; id: string }) {
  const limit = 100;
  const rows: CatalogRow[] = [];
  for (let offset = 0; ; offset += limit) {
    let query = client.from('acogida_' + key).select(columns);
    if (filter) query = query.eq(filter.field, filter.id);
    const { data, error } = await query.order('id').range(offset, offset + limit - 1).abortSignal(signal);
    if (error) throw error;
    const page = data as unknown as CatalogRow[];
    rows.push(...page);
    if (page.length < limit) return rows;
  }
}

export async function readCatalog(client: Client, signal: AbortSignal): Promise<Catalog> {
  const lists = await Promise.all(sections.map(async ({ key, columns }) => [
    key, await readRows(client, key, translationIndexes[key] ?? columns, signal),
  ] as const));
  return Object.fromEntries(lists) as Catalog;
}

export function readTranslations(client: Client, target: TranslationTarget, id: string, signal: AbortSignal) {
  const section = translationSection(target);
  return readRows(client, section.key, section.columns, signal, { field: translationTargets[target].field, id });
}

export async function saveEntry(client: Client, section: Section, row: CatalogRow | undefined, values: Record<string, FieldValue>) {
  const table = client.from(`acogida_${section.key}`);
  const operation = row ? table.update(values).eq('id', row.id) : table.insert(values);
  const { data, error } = await operation.select(section.columns).single();
  if (error) throw error;
  return data as unknown as CatalogRow;
}

export async function deleteCatalogEntry(client: Client, section: RemovableSection, id: string) {
  if (section !== 'locations') {
    const { error } = await client.rpc('acogida_delete_catalog_entry', { p_section: section, p_id: id });
    if (error) throw error;
    return true;
  }

  const { data, error } = await client.auth.getSession();
  if (error || !data.session) throw new Error('Vuelve a iniciar sesión para eliminar localizaciones.');
  const body = new FormData();
  body.set('location', id);
  const response = await fetch(import.meta.env.BASE_URL + 'api/media.php?action=delete-location', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + data.session.access_token },
    body,
  });
  const result = await response.json().catch(() => undefined);
  if (!response.ok || typeof result?.cleaned !== 'boolean') {
    throw new Error(result?.error ?? 'No se pudo confirmar la eliminación.');
  }
  return result.cleaned as boolean;
}

export function errorMessage(error: unknown) {
  if (error && typeof error === 'object') {
    if ('code' in error && error.code === '23505') return 'Ya existe un registro con esa combinación.';
    if ('code' in error && error.code === '42501') return 'Tu cuenta no tiene permiso para realizar esta operación.';
    if ('message' in error && typeof error.message === 'string') return error.message;
  }
  return 'No se pudo completar la operación.';
}

export async function readActiveAudio(client: Client, signal: AbortSignal): Promise<ActiveAudio[]> {
  const limit = 100;
  const rows: ActiveAudio[] = [];
  for (let offset = 0; ; offset += limit) {
    const { data, error } = await client.from('acogida_location_audios')
      .select('location_id,language_id').eq('active', true).order('id')
      .range(offset, offset + limit - 1).abortSignal(signal);
    if (error) throw error;
    rows.push(...data);
    if (data.length < limit) return rows;
  }
}
