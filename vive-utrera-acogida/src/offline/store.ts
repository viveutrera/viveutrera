import type { InstalledPack, OfflineDraft, OfflineLibrary, PendingDownload } from './model';

export interface Asset {
  path: string;
  bytes: number;
  hash: string;
  blob: Blob;
}

type SharedEntry = { key: string; data: OfflineDraft['shared'] };
type Stores = 'packs' | 'shared' | 'assets' | 'pending';
const allStores: Stores[] = ['packs', 'shared', 'assets', 'pending'];
let connection: Promise<IDBDatabase> | undefined;

function database() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('vive-utrera-acogida-offline', 2);
      open.onupgradeneeded = ({ oldVersion }) => {
        if (oldVersion < 1) {
          open.result.createObjectStore('packs', { keyPath: 'language.code' });
          open.result.createObjectStore('shared', { keyPath: 'key' });
          open.result.createObjectStore('assets', { keyPath: 'path' });
        }
        open.result.createObjectStore('pending', { keyPath: 'language.code' });
      };
      open.onsuccess = () => {
        open.result.onversionchange = () => { open.result.close(); connection = undefined; };
        resolve(open.result);
      };
      open.onerror = () => reject(open.error);
    }).catch((error) => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

function result<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readLibrary(): Promise<OfflineLibrary> {
  const db = await database();
  const tx = db.transaction(['packs', 'shared', 'pending'], 'readonly');
  const [packs, shared, pending] = await Promise.all([
    result<InstalledPack[]>(tx.objectStore('packs').getAll()),
    result<SharedEntry[]>(tx.objectStore('shared').getAll()),
    result<PendingDownload[]>(tx.objectStore('pending').getAll()),
  ]);
  return { packs, pending, shared: Object.fromEntries(shared.map(({ key, data }) => [key, data])) };
}

export async function readAsset(path: string): Promise<Asset | undefined> {
  const db = await database();
  return result(db.transaction('assets').objectStore('assets').get(path));
}

function prune(tx: IDBTransaction) {
  const installed = tx.objectStore('packs').getAll();
  const pending = tx.objectStore('pending').getAll();
  pending.onsuccess = () => {
    const packs = installed.result as InstalledPack[];
    const downloads = pending.result as PendingDownload[];
    const paths = new Set([
      ...packs.flatMap((pack) => pack.resources.map((asset) => asset.path)),
      ...downloads.flatMap((download) => download.resources),
    ]);
    const snapshots = new Set(packs.map((pack) => pack.sharedKey));
    const assets = tx.objectStore('assets');
    const shared = tx.objectStore('shared');
    const assetKeys = assets.getAllKeys();
    const sharedKeys = shared.getAllKeys();
    assetKeys.onsuccess = () => {
      for (const key of assetKeys.result) if (!paths.has(String(key))) assets.delete(key);
    };
    sharedKeys.onsuccess = () => {
      for (const key of sharedKeys.result) if (!snapshots.has(String(key))) shared.delete(key);
    };
  };
}

async function write(
  stores: Stores[],
  apply: (tx: IDBTransaction, abort: (message: string) => void) => void,
) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite');
    let failure: Error | undefined;
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('No se pudo guardar el paquete.'));
    apply(tx, (message) => {
      failure = new Error(message);
      tx.abort();
    });
  });
}

const changed = 'La descarga ha cambiado en otra pestaña. Vuelve a cargar la lista.';

export async function beginDownload(draft: OfflineDraft, expected?: string) {
  let alreadyInstalled = false;
  await write(allStores, (tx, abort) => {
    const code = draft.language.code;
    const packs = tx.objectStore('packs');
    const pending = tx.objectStore('pending');
    const stored = packs.get(code);
    stored.onsuccess = () => {
      if (stored.result?.version === draft.version) {
        alreadyInstalled = true;
        return;
      }
      if (stored.result?.version !== expected) return abort(changed);

      const previous = pending.get(code);
      previous.onsuccess = () => {
        if (previous.result?.version === draft.version) return;
        const current: PendingDownload = {
          language: draft.language,
          version: draft.version,
          resources: draft.resources,
          downloaded: [],
        };
        pending.put(current);
        if (previous.result) prune(tx);
      };
    };
  });
  return !alreadyInstalled;
}

export function recordAsset(draft: OfflineDraft, asset: Asset, newlyFetched: boolean) {
  return write(['pending', 'assets'], (tx, abort) => {
    const pending = tx.objectStore('pending');
    const request = pending.get(draft.language.code);
    request.onsuccess = () => {
      const item: PendingDownload | undefined = request.result;
      if (item?.version !== draft.version || !item.resources.includes(asset.path)) return abort(changed);
      if (newlyFetched) tx.objectStore('assets').put(asset);
      const downloaded = item.downloaded.filter(({ path }) => path !== asset.path);
      downloaded.push({ path: asset.path, bytes: asset.bytes });
      pending.put({ ...item, downloaded });
    };
  });
}

export function finishDownload(draft: OfflineDraft, expected?: string) {
  return write(allStores, (tx, abort) => {
    const code = draft.language.code;
    const packs = tx.objectStore('packs');
    const pending = tx.objectStore('pending');
    const previous = packs.get(code);
    const request = pending.get(code);
    request.onsuccess = () => {
      if (previous.result?.version === draft.version) return;
      if (previous.result?.version !== expected || request.result?.version !== draft.version) return abort(changed);

      const { shared: snapshot, resources, ...fields } = draft;
      const saved: PendingDownload = request.result;
      const staged = new Set(saved.downloaded.map(({ path }) => path));
      if (staged.size !== resources.length || resources.some((path) => !staged.has(path))) {
        return abort('Faltan archivos del manifiesto.');
      }

      const installed: InstalledPack = { ...fields, installedAt: Date.now(), resources: saved.downloaded };
      tx.objectStore('shared').put({ key: draft.sharedKey, data: snapshot });
      packs.put(installed);
      pending.delete(code);
      prune(tx);
    };
  });
}

export function removePack(code: string) {
  return write(allStores, (tx) => {
    tx.objectStore('packs').delete(code);
    tx.objectStore('pending').delete(code);
    prune(tx);
  });
}

export function discardDownload(code: string) {
  return write(allStores, (tx) => {
    tx.objectStore('pending').delete(code);
    prune(tx);
  });
}
