import { checksum, type OfflineDraft } from './model';
import { beginDownload, finishDownload, readAsset, recordAsset } from './store';

interface Resource {
  path: string;
  bytes?: number;
  validator?: string;
}

export interface DownloadPlan {
  drafts: OfflineDraft[];
  files: Map<string, Resource>;
  bytes: number;
  missingSizes: boolean;
}

const lengthOf = (response: Response) => {
  const raw = response.headers.get('content-length');
  const length = Number(raw);
  return raw && Number.isSafeInteger(length) && length > 0 && !response.headers.get('content-encoding')
    ? length : undefined;
};

const validatorOf = (response: Response) => response.headers.get('etag') ?? response.headers.get('last-modified') ?? undefined;

function checkSignal(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException('Descarga pausada', 'AbortError');
}

async function inspect(path: string, signal: AbortSignal) {
  checkSignal(signal);
  const existing = await readAsset(path);
  if (existing && existing.blob.size === existing.bytes) {
    return { resource: { path, bytes: existing.bytes }, cached: true };
  }
  const reply = await fetch(path, { method: 'HEAD', cache: 'no-store', signal });
  if (!reply.ok && reply.status !== 405 && reply.status !== 501) throw new Error('Falta un recurso del paquete en el servidor.');
  return {
    resource: { path, bytes: reply.ok ? lengthOf(reply) : undefined, validator: reply.ok ? validatorOf(reply) : undefined },
    cached: false,
  };
}

export async function planDownload(drafts: OfflineDraft[], signal: AbortSignal): Promise<DownloadPlan> {
  const paths = [...new Set(drafts.flatMap((draft) => draft.resources))];
  const files = new Map<string, Resource>();
  const shared = new Map(drafts.map(({ sharedKey, shared }) => [sharedKey, shared]));
  const text = { shared: [...shared.values()], packs: drafts.map((draft) => ({ ...draft, shared: undefined })) };
  let bytes = new TextEncoder().encode(JSON.stringify(text)).byteLength;
  let missingSizes = false;
  const concurrency = 6;
  for (let i = 0; i < paths.length; i += concurrency) {
    const batch = await Promise.all(paths.slice(i, i + concurrency).map((path) => inspect(path, signal)));
    for (const { resource, cached } of batch) {
      files.set(resource.path, resource);
      if (cached) continue;
      if (resource.bytes == null) missingSizes = true;
      else bytes += resource.bytes;
    }
  }
  return { drafts, files, bytes, missingSizes };
}

async function fetchAsset(path: string, metadata: Resource, signal: AbortSignal) {
  const response = await fetch(path, { cache: 'no-store', signal });
  if (!response.ok || response.redirected || response.status !== 200) throw new Error('No se pudo descargar un archivo del idioma.');
  const blob = await response.blob();
  const expectedType = /\.(?:jpe?g|png|webp)(?:\?|$)/i.test(path) ? 'image/' : 'audio/';
  const bytes = metadata.bytes ?? lengthOf(response);
  if (!blob.type.startsWith(expectedType) || blob.size <= 0 || (bytes != null && blob.size !== bytes) ||
      (metadata.validator && metadata.validator !== validatorOf(response))) {
    throw new Error('Un archivo no coincide con el manifiesto del idioma. Vuelve a preparar la descarga.');
  }
  return { path, blob, bytes: blob.size, hash: await checksum(await blob.arrayBuffer()) };
}

export async function downloadPack(
  draft: OfflineDraft, plan: DownloadPlan, expected: string | undefined, signal: AbortSignal,
  progress: (done: number, total: number) => void,
) {
  checkSignal(signal);
  const total = draft.resources.length;
  if (!await beginDownload(draft, expected)) {
    progress(total, total);
    return;
  }

  let done = 0;
  progress(done, total);
  for (const path of draft.resources) {
    checkSignal(signal);
    const metadata = plan.files.get(path);
    if (!metadata) throw new Error('El manifiesto del idioma está incompleto.');
    const cached = await readAsset(path);
    const valid = cached && cached.bytes === cached.blob.size &&
      await checksum(await cached.blob.arrayBuffer()) === cached.hash;
    const asset = valid ? cached : await fetchAsset(path, metadata, signal);
    await recordAsset(draft, asset, !valid);
    progress(++done, total);
  }
  checkSignal(signal);
  await finishDownload(draft, expected);
}
