import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState, type ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { CatalogEditor } from '../src/admin/CatalogEditor';
import { removeCatalogRow, sections, upsertCatalogRow, type Catalog, type CatalogRow } from '../src/admin/catalog';
import type { TranslationTarget } from '../src/admin/translations';

afterEach(cleanup);

const seed: Catalog = {
  locations: [{ id: 'office', slug: 'oficina', category_id: 'public', status: 'published' },
    { id: 'station', slug: 'estacion', category_id: 'public', status: 'draft' }],
  categories: [{ id: 'public', slug: 'servicios', active: true }],
  languages: [
    { id: 'es', code: 'es', name_es: 'Español', active: true, text_enabled: true, is_default: true, position: 1 },
    { id: 'fr', code: 'fr', name_es: 'Francés', active: true, text_enabled: true, position: 2, icon: '🇫🇷' },
    { id: 'en', code: 'en', name_es: 'Inglés', active: true, text_enabled: true, position: 3 },
    { id: 'ar', code: 'ar', name_es: 'Árabe', active: false, text_enabled: true, position: 4 },
    { id: 'wo', code: 'wo', name_es: 'Wólof', active: true, text_enabled: false, position: 5 },
  ],
  location_translations: [
    { id: 'office-es', language_id: 'es', location_id: 'office', name: 'Oficina', description: 'Atención al público', status: 'published' },
    { id: 'office-en', language_id: 'en', location_id: 'office', name: 'Office', status: 'pending' },
    { id: 'office-ar', language_id: 'ar', location_id: 'office', name: 'المكتب', status: 'published' },
    { id: 'station-es', language_id: 'es', location_id: 'station', name: 'Estación', status: 'review' },
  ],
  category_translations: [{ id: 'public-es', language_id: 'es', category_id: 'public', name: 'Servicios' }],
  ui_translations: [
    { id: 'search-es', language_id: 'es', key: 'home.search', value: 'Busca un servicio' },
    { id: 'search-en', language_id: 'en', key: 'home.search', value: 'Find a service' },
  ],
};

function editor(target: TranslationTarget, initial = seed) {
  let records = structuredClone(initial);
  const reads = vi.fn();
  const writes = vi.fn();
  const removals = vi.fn();
  const client = {
    from: (table: string) => {
      const key = table.replace(/^acogida_/, '') as keyof Catalog;
      let filter: (row: CatalogRow) => boolean = () => true;
      const query = {
        select: () => query,
        eq: (field: string, id: string) => {
          reads(table, field, id);
          filter = (row: CatalogRow) => row[field] === id;
          return query;
        },
        order: () => query,
        range: () => query,
        abortSignal: async () => ({ data: records[key].filter(filter), error: null }),
      };
      return query;
    },
  } as unknown as NonNullable<ComponentProps<typeof CatalogEditor>['client']>;

  function Store() {
    const [catalog, setCatalog] = useState(records);

    function update(next: Catalog) {
      records = next;
      setCatalog(next);
    }

    return (
      <>
        <button type="button" onClick={() => {
          const language = records.languages.find(({ id }) => id === 'ar')!;
          update(upsertCatalogRow(records, 'languages', { ...language, active: !language.active }));
        }}>Cambiar disponibilidad del árabe</button>
        <button type="button" onClick={() => update(upsertCatalogRow(records, 'languages', {
          id: 'pt', code: 'pt', name_es: 'Portugués', position: 6, active: true, text_enabled: true,
        }))}>Añadir idioma de prueba</button>
        <CatalogEditor catalog={catalog} client={client} section={sections.find(({ key }) => key === target)!}
          save={async (previous, values) => {
            const saved = { id: 'new-record', ...previous, ...values };
            update(upsertCatalogRow(records, target, saved));
            return saved;
          }}
          saveTranslation={async (key, previous, values) => {
            const saved = { id: 'new-text', ...previous, ...values };
            writes(key, previous, values);
            update(upsertCatalogRow(records, key, saved));
            return saved;
          }}
          removeRecord={async (key, id) => {
            removals(key, id);
            update(removeCatalogRow(records, key, id));
            return true;
          }} />
      </>
    );
  }
  render(<Store />);
  return { reads, writes, removals };
}

async function openTranslations() {
  const tab = screen.getByRole('tab', { name: 'Traducciones' });
  fireEvent.click(tab);
  return within(await screen.findByRole('table', { name: 'Traducciones por idioma' }));
}

it('carga las traducciones al abrir la pestaña y conserva la selección durante el alta, edición y borrado', async () => {
  const { reads, writes, removals } = editor('locations');
  fireEvent.click(screen.getByRole('button', { name: 'Oficina' }));
  const general = screen.getByRole('tab', { name: 'Datos generales' });
  expect(general.getAttribute('aria-selected')).toBe('true');
  expect(reads).not.toHaveBeenCalled();

  fireEvent.keyDown(general, { key: 'ArrowRight' });
  const table = within(await screen.findByRole('table', { name: 'Traducciones por idioma' }));
  expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Traducciones' }));
  expect(reads).toHaveBeenCalledWith('acogida_location_translations', 'location_id', 'office');
  expect(table.getAllByRole('rowheader').map((row) => row.textContent)).toEqual(['Español', '🇫🇷 Francés', 'Inglés']);
  expect(table.getByText('Pendiente')).toBeTruthy();
  expect(table.getByText('Sin traducir')).toBeTruthy();
  const summary = within(screen.getByRole('table', { name: 'Localizaciones' }));
  const coverage = () => within(summary.getByRole('row', { name: /Oficina/ })).getByRole('progressbar');
  expect(coverage().getAttribute('value')).toBe('1');

  fireEvent.click(table.getByRole('button', { name: /Traducir.*Francés/ }));
  expect(screen.getByText('Referencia en español')).toBeTruthy();
  expect(screen.getByText('Atención al público')).toBeTruthy();
  expect(screen.queryByRole('combobox', { name: 'Idioma' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(writes).not.toHaveBeenCalled();

  fireEvent.change(screen.getByRole('combobox', { name: 'Cobertura de traducciones' }), { target: { value: 'pending' } });
  fireEvent.click(summary.getByRole('button', { name: 'Oficina' }));
  const formTable = within(await screen.findByRole('table', { name: 'Traducciones por idioma' }));
  fireEvent.click(formTable.getByRole('button', { name: /Traducir.*Francés/ }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Nombre' }), { target: { value: 'Bureau' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Traducción guardada.');
  expect(writes).toHaveBeenCalledWith('location_translations', undefined, expect.objectContaining({
    location_id: 'office', language_id: 'fr', name: 'Bureau', status: 'pending',
  }));
  expect(coverage().getAttribute('value')).toBe('1');

  fireEvent.click(formTable.getByRole('button', { name: /Editar.*Francés/ }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Estado' }), { target: { value: 'published' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Traducción guardada.');
  expect(coverage().getAttribute('value')).toBe('2');

  fireEvent.click(formTable.getByRole('button', { name: /Editar.*Francés/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar texto de localización' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar texto de localización' }));
  await screen.findByText('Traducción eliminada.');
  expect(formTable.getByRole('button', { name: /Traducir.*Francés/ })).toBeTruthy();
  expect(removals).toHaveBeenCalledWith('location_translations', 'new-text');
  expect(coverage().getAttribute('value')).toBe('1');

  fireEvent.click(summary.getByRole('button', { name: 'Estación' }));
  expect(screen.getByRole('tab', { name: 'Traducciones' }).getAttribute('aria-selected')).toBe('true');
  expect(screen.queryByText('Office')).toBeNull();
  const station = within(await screen.findByRole('table', { name: 'Traducciones por idioma' }));
  expect(station.getByText('En revisión')).toBeTruthy();
  expect(reads).toHaveBeenLastCalledWith('acogida_location_translations', 'location_id', 'station');
});

it('mantiene las traducciones de idiomas inactivos, ajusta la cobertura y respeta la dirección del texto', async () => {
  editor('locations');
  fireEvent.click(screen.getByRole('button', { name: 'Oficina' }));
  const table = await openTranslations();
  expect(table.queryByText('Árabe')).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar idiomas inactivos' }));
  const arabic = table.getByText('المكتب');
  expect(arabic.tagName).toBe('BDI');
  expect(arabic.getAttribute('lang')).toBe('ar');
  fireEvent.click(table.getByRole('button', { name: 'Editar Árabe' }));
  expect(screen.getByRole('textbox', { name: 'Nombre' }).getAttribute('dir')).toBe('auto');
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

  const panel = within(screen.getByRole('tabpanel'));
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar disponibilidad del árabe' }));
  expect(panel.getByText('2 de 4')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar disponibilidad del árabe' }));
  expect(panel.getByText('1 de 3')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Añadir idioma de prueba' }));
  expect(panel.getByText('1 de 4')).toBeTruthy();
  expect(table.getByRole('button', { name: 'Traducir Portugués' })).toBeTruthy();
});

it.each(['locations', 'categories'] as const)('muestra los idiomas de una ficha nueva de %s sin crear textos', async (target) => {
  const { writes } = editor(target);
  fireEvent.click(screen.getByRole('button', { name: 'Nuevo registro' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Identificador para la URL' }), { target: { value: 'nueva' } });
  if (target === 'locations') fireEvent.change(screen.getByRole('combobox', { name: 'Categoría' }), { target: { value: 'public' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Cambios guardados.');
  const table = await openTranslations();
  expect(table.getAllByText('Sin traducir')).toHaveLength(3);
  expect(writes).not.toHaveBeenCalled();
});

it('agrupa la interfaz por clave y muestra los idiomas activos en ambas secciones', async () => {
  const { reads } = editor('ui_translations');
  const list = within(screen.getByRole('table', { name: 'Textos de la interfaz' }));
  expect(list.getAllByRole('row')).toHaveLength(2);
  expect(list.getByText('Busca un servicio')).toBeTruthy();
  expect(list.getByText('2 de 3')).toBeTruthy();
  const table = await openTranslations();
  expect(reads).toHaveBeenCalledWith('acogida_ui_translations', 'key', 'home.search');
  expect(table.getByRole('button', { name: /Traducir.*Francés/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Añadir idioma de prueba' }));
  expect(table.getByRole('button', { name: 'Traducir Portugués' })).toBeTruthy();
});
