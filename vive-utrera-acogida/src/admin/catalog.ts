import { formatLanguageLabel } from '../content';
import { categoryIconOptions } from '../category-icons';

export type CatalogSection =
  | 'locations'
  | 'categories'
  | 'languages'
  | 'location_translations'
  | 'category_translations'
  | 'ui_translations';

export type RemovableSection = Exclude<CatalogSection, 'ui_translations'>;

export type FieldValue = string | number | boolean | null;
export type CatalogRow = { id: string } & Record<string, FieldValue>;
export type Catalog = Record<CatalogSection, CatalogRow[]>;

export interface Field {
  name: string;
  label: string;
  kind?: 'checkbox' | 'number' | 'textarea' | 'select' | 'url' | 'tel' | 'email' | 'coordinates' | 'category-icon';
  required?: boolean;
  initial?: FieldValue;
  fixed?: boolean;
  pattern?: string;
  maxLength?: number;
  options?: { value: string; label: string }[];
  reference?: 'languages' | 'categories' | 'locations' | 'uiKeys';
}

export interface Section {
  key: CatalogSection;
  title: string;
  columns: string;
  fields: Field[];
  summary: { name: string; title: string }[];
  label: (row: CatalogRow, catalog: Catalog) => string;
}

const slug: Field = {
  name: 'slug',
  label: 'Identificador para la URL',
  required: true,
  fixed: true,
  pattern: '[a-z0-9]+(-[a-z0-9]+)*',
};

const position: Field = { name: 'position', label: 'Orden', kind: 'number', required: true, initial: 0 };
const active: Field = { name: 'active', label: 'Activo', kind: 'checkbox' };

function languageField(): Field {
  return { name: 'language_id', label: 'Idioma', kind: 'select', reference: 'languages', required: true, fixed: true };
}

function selectStatus(
  initial: string,
  options: [string, string][],
): Field {
  return {
    name: 'status',
    label: 'Estado',
    kind: 'select',
    required: true,
    initial,
    options: options.map(([value, label]) => ({ value, label })),
  };
}

export function adminLanguageLabel(row: CatalogRow) {
  return formatLanguageLabel(String(row.name_es), typeof row.icon === 'string' ? row.icon : undefined);
}

type NamedSection = 'locations' | 'categories' | 'languages';
const nameIndexes = new WeakMap<Catalog, Record<NamedSection, Map<string, string>>>();

export function entityName(catalog: Catalog, section: NamedSection, id: FieldValue) {
  if (typeof id !== 'string') return '';
  let names = nameIndexes.get(catalog);
  if (!names) {
    const defaultId = catalog.languages.find((language) => language.is_default)?.id;
    function namesFor(rows: CatalogRow[], translations: CatalogRow[], field: string) {
      const preferred = new Map<string, FieldValue>();
      for (const translation of translations) {
        const key = String(translation[field]);
        if (!preferred.has(key) || translation.language_id === defaultId) preferred.set(key, translation.name);
      }
      return new Map(rows.map((row) => [row.id, String(preferred.get(row.id) ?? row.slug)]));
    }
    names = {
      locations: namesFor(catalog.locations, catalog.location_translations, 'location_id'),
      categories: namesFor(catalog.categories, catalog.category_translations, 'category_id'),
      languages: new Map(catalog.languages.map((row) => [row.id, adminLanguageLabel(row)])),
    };
    nameIndexes.set(catalog, names);
  }
  return names[section].get(id) ?? '';
}

export const sections: Section[] = [
  {
    key: 'locations',
    title: 'Localizaciones',
    columns: 'id,category_id,slug,address,latitude,longitude,phone,email,website,schedule,image_path,featured,status,position',
    summary: [
      { name: 'record', title: 'Localización' },
      { name: 'category_id', title: 'Categoría' },
      { name: 'status', title: 'Estado' },
      { name: 'featured', title: 'Destacada' },
    ],
    fields: [
      slug,
      { name: 'category_id', label: 'Categoría', kind: 'select', reference: 'categories', required: true },
      selectStatus('draft', [['draft', 'Borrador'], ['published', 'Publicada'], ['archived', 'Archivada']]),
      { name: 'featured', label: 'Destacada', kind: 'checkbox' },
      position,
      { name: 'address', label: 'Dirección' },
      { name: 'phone', label: 'Teléfono', kind: 'tel' },
      { name: 'email', label: 'Correo electrónico', kind: 'email' },
      { name: 'website', label: 'Sitio web', kind: 'url' },
      { name: 'schedule', label: 'Horario', kind: 'textarea' },
      { name: 'coordinates', label: 'Latitud y longitud', kind: 'coordinates' },
    ],
    label: (row, catalog) => entityName(catalog, 'locations', row.id),
  },
  {
    key: 'categories',
    title: 'Categorías',
    columns: 'id,slug,icon,position,active',
    summary: [
      { name: 'record', title: 'Categoría' },
      { name: 'slug', title: 'Identificador' },
      { name: 'active', title: 'Activa' },
      { name: 'position', title: 'Orden' },
    ],
    fields: [
      slug, position, active,
      {
        name: 'icon', label: 'Icono', kind: 'category-icon',
        options: categoryIconOptions,
      },
    ],
    label: (row, catalog) => entityName(catalog, 'categories', row.id),
  },
  {
    key: 'languages',
    title: 'Idiomas',
    columns: 'id,code,name_native,name_es,icon,position,active,text_enabled,is_default',
    summary: [
      { name: 'name_es', title: 'Idioma' },
      { name: 'icon', title: 'Símbolo' },
      { name: 'code', title: 'Código' },
      { name: 'text_enabled', title: 'Textos escritos' },
      { name: 'position', title: 'Orden' },
      { name: 'active', title: 'Activo' },
    ],
    fields: [
      { name: 'code', label: 'Código BCP 47', required: true, fixed: true, pattern: '[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*' },
      { name: 'name_native', label: 'Nombre en el idioma', required: true },
      { name: 'name_es', label: 'Nombre en español', required: true },
      { name: 'icon', label: 'Símbolo o emoji', maxLength: 12 },
      position, active,
      { name: 'text_enabled', label: 'Admite textos escritos', kind: 'checkbox', initial: true },
    ],
    label: (row) => adminLanguageLabel(row) + (row.text_enabled ? '' : ' · Solo audio'),
  },
  {
    key: 'location_translations',
    title: 'Textos de localizaciones',
    columns: 'id,location_id,language_id,name,description,directions,additional_info,status',
    summary: [
      { name: 'location_id', title: 'Localización' },
      { name: 'language_id', title: 'Idioma' },
      { name: 'name', title: 'Nombre' },
      { name: 'status', title: 'Estado' },
    ],
    fields: [
      { name: 'location_id', label: 'Localización', kind: 'select', reference: 'locations', required: true, fixed: true },
      languageField(),
      { name: 'name', label: 'Nombre', required: true },
      selectStatus('pending', [['pending', 'Pendiente'], ['review', 'En revisión'], ['published', 'Publicada']]),
      { name: 'description', label: 'Descripción', kind: 'textarea' },
      { name: 'directions', label: 'Cómo llegar', kind: 'textarea' },
      { name: 'additional_info', label: 'Información adicional', kind: 'textarea' },
    ],
    label: (row, catalog) => `${row.name} · ${entityName(catalog, 'languages', row.language_id)}`,
  },
  {
    key: 'category_translations',
    title: 'Textos de categorías',
    columns: 'id,category_id,language_id,name,description',
    summary: [
      { name: 'category_id', title: 'Categoría' },
      { name: 'language_id', title: 'Idioma' },
      { name: 'name', title: 'Nombre' },
    ],
    fields: [
      { name: 'category_id', label: 'Categoría', kind: 'select', reference: 'categories', required: true, fixed: true },
      languageField(),
      { name: 'name', label: 'Nombre', required: true },
      { name: 'description', label: 'Descripción', kind: 'textarea' },
    ],
    label: (row, catalog) => `${row.name} · ${entityName(catalog, 'languages', row.language_id)}`,
  },
  {
    key: 'ui_translations',
    title: 'Textos de la interfaz',
    columns: 'id,language_id,key,value',
    summary: [
      { name: 'key', title: 'Clave' },
      { name: 'language_id', title: 'Idioma' },
      { name: 'value', title: 'Traducción' },
    ],
    fields: [
      languageField(),
      { name: 'key', label: 'Texto de la aplicación', kind: 'select', reference: 'uiKeys', required: true, fixed: true },
      { name: 'value', label: 'Traducción', kind: 'textarea', required: true },
    ],
    label: (row, catalog) => `${row.value} · ${entityName(catalog, 'languages', row.language_id)}`,
  },
];

export function upsertCatalogRow(catalog: Catalog, key: CatalogSection, row: CatalogRow): Catalog {
  const records = catalog[key];
  const updated = records.some((record) => record.id === row.id)
    ? records.map((record) => record.id === row.id ? row : record)
    : [...records, row];
  return { ...catalog, [key]: updated };
}

export function removeCatalogRow(catalog: Catalog, key: RemovableSection, id: string): Catalog {
  const updated = { ...catalog, [key]: catalog[key].filter((row) => row.id !== id) };
  if (key === 'languages') {
    updated.location_translations = updated.location_translations.filter((row) => row.language_id !== id);
    updated.category_translations = updated.category_translations.filter((row) => row.language_id !== id);
    updated.ui_translations = updated.ui_translations.filter((row) => row.language_id !== id);
  } else if (key === 'categories') {
    updated.category_translations = updated.category_translations.filter((row) => row.category_id !== id);
  } else if (key === 'locations') {
    updated.location_translations = updated.location_translations.filter((row) => row.location_id !== id);
  }
  return updated;
}

export function fieldOptions(field: Field, catalog: Catalog, currentValue?: FieldValue) {
  if (field.reference === 'uiKeys') {
    const base = catalog.languages.find((language) => language.is_default);
    return catalog.ui_translations.filter((entry) => entry.language_id === base?.id)
      .map((entry) => ({ value: String(entry.key), label: `${entry.value} (${entry.key})` }));
  }
  if (!field.reference) return field.options ?? [];

  const target = field.reference;
  return catalog[target]
    .filter((entry) => target !== 'languages' || entry.text_enabled || entry.id === currentValue)
    .map((entry) => ({ value: entry.id, label: entityName(catalog, target, entry.id) }));
}

export function coordinateText(row?: CatalogRow) {
  return row?.latitude != null && row.longitude != null ? `${row.latitude}, ${row.longitude}` : '';
}

export function parseCoordinates(text: string) {
  if (!text) return { latitude: null, longitude: null };

  const decimal = '[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
  const parts = new RegExp(`^(${decimal})\\s*,\\s*(${decimal})$`).exec(text);
  if (!parts) return undefined;

  const latitude = Number(parts[1]);
  const longitude = Number(parts[2]);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;

  return { latitude, longitude };
}

export function displayValue(name: string, section: Section, row: CatalogRow, catalog: Catalog) {
  if (name === 'record') return section.label(row, catalog);
  if (name === 'coordinates') return coordinateText(row);
  const value = row[name];
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  const field = section.fields.find((entry) => entry.name === name);
  if (field?.reference && field.reference !== 'uiKeys') return entityName(catalog, field.reference, value);
  return field?.options?.find((entry) => entry.value === value)?.label ?? String(value ?? '');
}
