import { entityName, type Catalog, type CatalogRow } from './catalog';

export type TranslationCoverage = 'published' | 'review' | 'pending' | 'missing' | 'audioOnly';

export interface ActiveAudio {
  location_id: string;
  language_id: string;
}

export interface CoverageRow {
  id: string;
  name: string;
  category: string;
  published: boolean;
  translation: TranslationCoverage;
  tracks: number;
}

const collator = new Intl.Collator('es', { numeric: true });
const keyFor = (location: string, language: string) => `${location}/${language}`;

export function buildCoverage(catalog: Catalog, audios: ActiveAudio[]) {
  const locations = catalog.locations
    .filter((row) => row.status !== 'archived')
    .map((row) => ({
      id: row.id,
      name: entityName(catalog, 'locations', row.id),
      category: entityName(catalog, 'categories', row.category_id),
      published: row.status === 'published',
    }))
    .sort((left, right) => collator.compare(left.name, right.name));

  const translations = new Map(catalog.location_translations.map((row) => [
    keyFor(String(row.location_id), String(row.language_id)), row.status,
  ]));
  const tracks = new Map<string, number>();
  for (const audio of audios) {
    const key = keyFor(audio.location_id, audio.language_id);
    tracks.set(key, (tracks.get(key) ?? 0) + 1);
  }

  function forLanguage(language: CatalogRow): CoverageRow[] {
    return locations.map((location) => {
      const key = keyFor(location.id, language.id);
      const status = translations.get(key);
      const translation = !language.text_enabled ? 'audioOnly'
        : status === 'published' || status === 'review' || status === 'pending' ? status : 'missing';
      return { ...location, translation, tracks: tracks.get(key) ?? 0 };
    });
  }

  const languages = [...catalog.languages].sort((left, right) =>
    Number(left.position ?? 0) - Number(right.position ?? 0) || collator.compare(String(left.name_es), String(right.name_es)));

  return {
    published: locations.filter((row) => row.published).length,
    total: locations.length,
    languages: languages.map((language) => {
      const rows = forLanguage(language);
      return {
        id: language.id,
        language, rows,
        published: rows.filter((row) => row.translation === 'published').length,
        review: rows.filter((row) => row.translation === 'review').length,
        pending: rows.filter((row) => row.translation === 'pending').length,
        missing: rows.filter((row) => row.translation === 'missing').length,
        withAudio: rows.filter((row) => row.tracks > 0).length,
      };
    }),
  };
}
