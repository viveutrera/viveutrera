import { sections, type Catalog, type CatalogRow, type CatalogSection } from './catalog';

export const translationTargets = {
  locations: { key: 'location_translations', field: 'location_id', text: 'name' },
  categories: { key: 'category_translations', field: 'category_id', text: 'name' },
  ui_translations: { key: 'ui_translations', field: 'key', text: 'value' },
} as const;

export type TranslationTarget = keyof typeof translationTargets;
export type TranslationSection = (typeof translationTargets)[TranslationTarget]['key'];

export function isTranslationTarget(key: CatalogSection): key is TranslationTarget {
  return key === 'locations' || key === 'categories' || key === 'ui_translations';
}

export function translationSection(target: TranslationTarget) {
  return sections.find(({ key }) => key === translationTargets[target].key)!;
}

export const translationIndexes: Partial<Record<CatalogSection, string>> = {
  location_translations: 'id,location_id,language_id,name,status',
  category_translations: 'id,category_id,language_id,name',
  ui_translations: 'id,key,language_id,value',
};

const collator = new Intl.Collator('es', { numeric: true });
export function writtenLanguages(catalog: Catalog) {
  return catalog.languages.filter((language) => language.text_enabled).sort((a, b) =>
    Number(a.position ?? 0) - Number(b.position ?? 0) || collator.compare(String(a.name_es), String(b.name_es)));
}

export function translationIsPublished(target: TranslationTarget, row?: CatalogRow) {
  const text = row?.[translationTargets[target].text];
  return typeof text === 'string' && text.trim().length > 0 && (target !== 'locations' || row?.status === 'published');
}

export function translationCounts(catalog: Catalog, target: TranslationTarget) {
  const { key, field } = translationTargets[target];
  const active = new Set(writtenLanguages(catalog).filter((language) => language.active).map(({ id }) => id));
  const counts = new Map<string, number>();
  for (const row of catalog[key]) {
    if (active.has(String(row.language_id)) && translationIsPublished(target, row)) {
      const id = String(row[field]);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return { total: active.size, counts };
}

export function spanishLanguage(catalog: Catalog) {
  return catalog.languages.find(({ code }) => code === 'es');
}

export function interfaceKeys(catalog: Catalog): CatalogRow[] {
  const spanish = spanishLanguage(catalog)?.id;
  const keys = new Map<string, CatalogRow>();
  for (const entry of catalog.ui_translations) {
    const key = String(entry.key);
    if (!keys.has(key) || entry.language_id === spanish) {
      keys.set(key, { id: key, key, value: entry.language_id === spanish ? entry.value : null });
    }
  }
  return [...keys.values()];
}
