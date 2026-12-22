import type { Audio, Category, GuideContent, Language, Location, LocationTranslation } from '../content';

type SharedGuide = GuideContent;
type LocalizedLocation = { translation?: LocationTranslation; audios: Audio[] };

export interface OfflineDraft {
  language: Language;
  version: string;
  sharedKey: string;
  shared: SharedGuide;
  messages?: Record<string, string>;
  categoryNames: Record<string, string>;
  locations: Record<string, LocalizedLocation>;
  resources: string[];
}

export interface InstalledPack extends Omit<OfflineDraft, 'shared' | 'resources'> {
  installedAt: number;
  resources: { path: string; bytes: number }[];
}

export interface PendingDownload {
  language: Language;
  version: string;
  resources: string[];
  downloaded: { path: string; bytes: number }[];
}

export interface OfflineLibrary {
  pending: PendingDownload[];
  packs: InstalledPack[];
  shared: Record<string, SharedGuide>;
}

export const emptyLibrary: OfflineLibrary = { packs: [], pending: [], shared: {} };

export function mediaPath(path: string) {
  const url = new URL(path, window.location.origin + import.meta.env.BASE_URL);
  if (url.origin !== window.location.origin ||
      (!url.pathname.startsWith('/media/acogida/') && !url.pathname.startsWith(import.meta.env.BASE_URL + 'demo/'))) {
    throw new Error('El recurso no pertenece a Acogida.');
  }
  return url.pathname + url.search;
}

export async function checksum(bytes: ArrayBuffer) {
  const result = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(result), (part) => part.toString(16).padStart(2, '0')).join('');
}

function contentVersion(value: unknown) {
  return checksum(new TextEncoder().encode(JSON.stringify(value)).buffer);
}

export async function makeDrafts(guide: GuideContent): Promise<OfflineDraft[]> {
  const base = guide.defaultLanguage;
  const baseFor = (values: Record<string, string>) => values[base] ? { [base]: values[base] } : {};
  const shared: SharedGuide = {
    ...guide,
    messages: guide.messages[base] ? { [base]: guide.messages[base] } : {},
    categories: guide.categories.map((category) => ({ ...category, names: baseFor(category.names) })),
    locations: guide.locations.map((location) => ({
      ...location,
      translations: location.translations[base]?.status === 'published' ? { [base]: location.translations[base] } : {},
      audios: [],
    })),
  };
  const sharedKey = await contentVersion(shared);
  return Promise.all(guide.languages.filter((language) => language.active).map(async (language) => {
    const { code, textEnabled } = language;
    const resources = new Set<string>();
    const categoryNames: Record<string, string> = Object.fromEntries(guide.categories.flatMap((category) =>
      textEnabled && code !== base && category.names[code] ? [[category.id, category.names[code]]] : [],
    ));
    const locations: Record<string, LocalizedLocation> = Object.fromEntries(guide.locations.flatMap((location) => {
      const translated = textEnabled && code !== base ? location.translations[code] : undefined;
      const translation = translated?.status === 'published' ? translated : undefined;
      if (!translation && location.translations[base]?.status !== 'published') return [];
      const audios = location.audios.filter((audio) => audio.language === code);
      if (location.imagePath) resources.add(mediaPath(location.imagePath));
      for (const audio of audios) resources.add(mediaPath(audio.path));
      return [[location.id, { translation, audios }]];
    }));
    const draft = {
      language, sharedKey,
      messages: textEnabled && code !== base ? guide.messages[code] : undefined,
      categoryNames, locations, resources: [...resources].sort(),
    };
    const version = await contentVersion(draft);
    return { ...draft, shared, version };
  }));
}

export function offlineGuide(library: OfflineLibrary, preference: string | null): { guide: GuideContent; code: string } | undefined {
  const pack = library.packs.find(({ language }) => language.code === preference) ??
    library.packs.find((item) => item.language.code === library.shared[item.sharedKey]?.defaultLanguage) ?? library.packs[0];
  if (!pack) return;
  const shared = library.shared[pack.sharedKey];
  if (!shared) return;
  const code = pack.language.code;

  const categories = shared.categories.map((category): Category => {
    const name = pack.categoryNames[category.id];
    return name ? { ...category, names: { ...category.names, [code]: name } } : category;
  });
  const locations = shared.locations.flatMap((location): Location[] => {
    const translation = pack.locations[location.id];
    if (!translation) return [];
    return [{
      ...location,
      translations: translation.translation ? { ...location.translations, [code]: translation.translation } : location.translations,
      audios: translation.audios,
    }];
  });

  return {
    code,
    guide: {
      ...shared, categories, locations,
      languages: [...new Map([...shared.languages, ...library.packs.map((item) => item.language)].map((item) => [item.code, item])).values()],
      messages: pack.messages ? { ...shared.messages, [code]: pack.messages } : shared.messages,
    },
  };
}

export function libraryBytes(library: OfflineLibrary) {
  const saved = [...library.packs.flatMap((pack) => pack.resources), ...library.pending.flatMap((item) => item.downloaded)];
  const binary = [...new Map(saved.map(({ path, bytes }) => [path, bytes])).values()]
    .reduce((total, bytes) => total + bytes, 0);
  return library.packs.length || library.pending.length
    ? binary + new TextEncoder().encode(JSON.stringify(library)).byteLength : 0;
}
