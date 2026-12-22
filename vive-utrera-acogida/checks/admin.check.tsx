import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState, type ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { CatalogEditor } from '../src/admin/CatalogEditor';
import { removeCatalogRow, sections, upsertCatalogRow, type Catalog, type CatalogRow, type CatalogSection, type RemovableSection } from '../src/admin/catalog';

vi.mock('../src/admin/api', () => ({ errorMessage: () => 'Error' }));
afterEach(cleanup);

const catalog: Catalog = {
  locations: [
    { id: 'draft', slug: 'borrador-de-prueba', category_id: 'services', status: 'draft', featured: false, position: 0 },
    {
      id: 'live', slug: 'oficina', category_id: 'services', status: 'published', featured: false, position: 0,
      latitude: 37.1763739338085, longitude: -5.784843619037251,
    },
  ],
  categories: [{ id: 'services', slug: 'servicios', active: true, position: 0 }],
  languages: [
    { id: 'spanish', name_es: 'Español', code: 'es', is_default: true, active: true, text_enabled: true },
    { id: 'arabic', name_es: 'Árabe', code: 'ar', active: true, text_enabled: false },
  ],
  location_translations: [],
  category_translations: [],
  ui_translations: [],
};

function editor(key: CatalogSection, data = catalog, remove?: (section: RemovableSection, id: string) => Promise<boolean>) {
  const section = sections.find((entry) => entry.key === key)!;
  const save = vi.fn(async (row, values) => ({ id: 'created', ...row, ...values }) as CatalogRow);
  function Store() {
    const [records, setRecords] = useState(data);
    return <CatalogEditor catalog={records} section={section} save={async (row, updates) => {
      const changed = await save(row, updates);
      setRecords((current) => upsertCatalogRow(current, key, changed));
      return changed;
    }} removeRecord={remove && (async (target, id) => {
      const cleaned = await remove(target, id);
      setRecords((current) => removeCatalogRow(current, target, id));
      return cleaned;
    })} />;
  }
  render(<Store />);
  return save;
}

it('selecciona la fila y permite destacar exclusivamente desde el detalle', async () => {
  const save = editor('locations');
  const table = within(screen.getByRole('table', { name: 'Localizaciones' }));
  expect(table.queryByRole('columnheader', { name: 'Acciones' })).toBeNull();
  const row = within(table.getByRole('row', { name: /oficina/ }));
  fireEvent.click(row.getByRole('cell', { name: 'Publicada' }));
  expect(row.getByRole('button', { name: 'oficina' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText('37.1763739338085, -5.784843619037251')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Editar registro' }));
  fireEvent.click(screen.getByLabelText('Destacada'));
  fireEvent.submit(screen.getByRole('form', { name: 'Editar registro' }));
  await screen.findByText('Cambios guardados.');
  expect(save).toHaveBeenCalledExactlyOnceWith(catalog.locations[1], expect.objectContaining({ featured: true }));
});


it('solo ofrece idiomas de texto al pulsar Nuevo y guarda el estado de la traducción', async () => {
  const save = editor('location_translations');
  expect(screen.queryByRole('textbox', { name: 'Nombre' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Nuevo registro' }));
  expect(screen.queryByRole('option', { name: 'Árabe' })).toBeNull();
  fireEvent.change(screen.getByLabelText('Localización'), { target: { value: 'live' } });
  fireEvent.change(screen.getByLabelText('Idioma'), { target: { value: 'spanish' } });
  fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Oficina' } });
  fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'published' } });
  fireEvent.submit(screen.getByRole('form', { name: 'Nuevo registro' }));

  await screen.findByText('Cambios guardados.');
  expect(save).toHaveBeenCalledExactlyOnceWith(undefined, {
    location_id: 'live', language_id: 'spanish', name: 'Oficina', status: 'published',
    description: null, directions: null, additional_info: null,
  });
  expect(screen.queryByRole('form')).toBeNull();
});

it('muestra diez filas por página y vuelve a la primera al filtrar', () => {
  editor('categories', {
    ...catalog,
    categories: Array.from({ length: 23 }, (_, n) => ({
      id: String(n + 1), slug: `categoria-${n + 1}`, active: true, position: n + 1,
    })),
  });
  const table = within(screen.getByRole('table', { name: 'Categorías' }));
  expect(table.getAllByRole('row')).toHaveLength(11);
  expect(table.getByRole('columnheader', { name: 'Orden' })).toBeTruthy();
  expect(screen.queryByRole('form')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  expect(screen.getByText(/Página 2 de 3/)).toBeTruthy();
  expect(table.queryByRole('columnheader', { name: 'Acciones' })).toBeNull();
  const category = table.getByRole('button', { name: 'categoria-12' });
  fireEvent.click(category);
  expect(category.getAttribute('aria-pressed')).toBe('true');
  expect(within(screen.getByRole('tabpanel')).getByText('categoria-12')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  expect(table.getAllByRole('row')).toHaveLength(4);
  expect((screen.getByRole('button', { name: 'Siguiente' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByRole('searchbox', { name: 'Filtrar registros' }), { target: { value: 'categoría-2' } });
  expect(table.getAllByRole('row')).toHaveLength(6);
  expect(screen.queryByRole('button', { name: 'Siguiente' })).toBeNull();
});

it('consulta, edita y guarda las coordenadas como dos valores numéricos', async () => {
  const save = editor('locations');
  fireEvent.click(screen.getByRole('button', { name: 'oficina' }));
  expect(screen.getByText('37.1763739338085, -5.784843619037251')).toBeTruthy();
  expect(screen.queryByRole('form')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Editar registro' }));
  const coordinates = screen.getByRole('textbox', { name: 'Latitud y longitud' }) as HTMLInputElement;
  expect(coordinates.value).toBe('37.1763739338085, -5.784843619037251');
  fireEvent.change(coordinates, { target: { value: '91, -181' } });
  const form = screen.getByRole('form', { name: 'Editar registro' });
  expect(within(form).getByRole('textbox', { name: 'Teléfono' }).getAttribute('type')).toBe('tel');
  fireEvent.submit(form);
  expect(screen.getByRole('alert').textContent).toContain('entre −90 y 90');
  expect(save).not.toHaveBeenCalled();

  fireEvent.change(coordinates, { target: { value: ' 38.1763739338085, -5.784843619037251 ' } });
  fireEvent.submit(form);
  await screen.findByText('Cambios guardados.');
  expect(save).toHaveBeenCalledExactlyOnceWith(catalog.locations[1], expect.objectContaining({
    latitude: 38.1763739338085, longitude: -5.784843619037251,
  }));
  expect(screen.getByText('38.1763739338085, -5.784843619037251')).toBeTruthy();
  expect(screen.queryByRole('form')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Nuevo registro' }));
  expect((screen.getByRole('textbox', { name: 'Latitud y longitud' }) as HTMLInputElement).value).toBe('');
  expect((screen.getByRole('textbox', { name: 'Identificador para la URL' }) as HTMLInputElement).value).toBe('');
});

it('puede vaciar las dos coordenadas y cancelar una edición sin cambios', async () => {
  const save = editor('locations');
  fireEvent.click(screen.getByRole('button', { name: 'oficina' }));
  fireEvent.click(screen.getByRole('button', { name: 'Editar registro' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Latitud y longitud' }), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(screen.getByText('37.1763739338085, -5.784843619037251')).toBeTruthy();
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Editar registro' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Latitud y longitud' }), { target: { value: '' } });
  fireEvent.submit(screen.getByRole('form', { name: 'Editar registro' }));
  await screen.findByText('Cambios guardados.');
  expect(save).toHaveBeenCalledExactlyOnceWith(catalog.locations[1], expect.objectContaining({
    latitude: null, longitude: null,
  }));
});

it('mantiene la fotografía y los audios vinculados a la ficha seleccionada', async () => {
  const photo = '/media/acogida/images/oficina.webp';
  const data = { ...catalog, locations: catalog.locations.map((row) => ({
    ...row, image_path: row.id === 'live' ? photo : null,
  })) };
  const query = {
    select: () => query,
    eq: vi.fn(() => query),
    order: () => query,
    range: () => query,
    abortSignal: async () => ({ data: [], error: null }),
  };
  const changePhoto = vi.fn().mockResolvedValue({ imagePath: null, cleaned: true });
  const client = { from: () => query } as unknown as NonNullable<ComponentProps<typeof CatalogEditor>['client']>;
  render(<CatalogEditor catalog={data} section={sections.find(({ key }) => key === 'locations')!}
    client={client} changePhoto={changePhoto} save={vi.fn()} />);

  for (const [name, hasPhoto] of [
    ['oficina', true], ['borrador-de-prueba', false], ['oficina', true],
  ] as const) {
    fireEvent.click(screen.getByRole('button', { name }));
    const pictures = screen.getAllByRole('region', { name: 'Fotografía de la localización' });
    expect(pictures).toHaveLength(1);
    if (hasPhoto) expect(within(pictures[0]).getByRole('img', { name: 'Fotografía actual' }).getAttribute('src')).toBe(photo);
    else expect(screen.queryByRole('img', { name: 'Fotografía actual' })).toBeNull();
  }

  fireEvent.click(screen.getByRole('button', { name: 'Editar registro' }));
  const photos = within(screen.getByRole('region', { name: 'Fotografía de la localización' }));
  expect(photos.queryByLabelText('Seleccionar una fotografía de sustitución')).toBeNull();
  fireEvent.click(photos.getByRole('button', { name: 'Editar fotografía' }));
  const record = screen.getByRole('form', { name: 'Editar registro' });
  fireEvent.click(within(record).getByRole('button', { name: 'Cancelar' }));
  expect(photos.getByLabelText('Seleccionar una fotografía de sustitución')).toBeTruthy();
  fireEvent.click(photos.getByRole('button', { name: 'Eliminar fotografía' }));
  fireEvent.click(photos.getByRole('button', { name: 'Confirmar eliminación' }));
  await photos.findByText('Fotografía eliminada.');
  expect(changePhoto).toHaveBeenCalledExactlyOnceWith(data.locations[1], null);

  fireEvent.click(screen.getByRole('tab', { name: 'Audios' }));
  await screen.findByText('Esta localización todavía no tiene audios.');
  expect(query.eq).toHaveBeenLastCalledWith('location_id', 'live');
  fireEvent.click(screen.getByRole('button', { name: 'borrador-de-prueba' }));
  expect(screen.getByRole('tab', { name: 'Audios' }).getAttribute('aria-selected')).toBe('true');
  await screen.findByText('Esta localización todavía no tiene audios.');
  expect(query.eq).toHaveBeenLastCalledWith('location_id', 'draft');
  expect(screen.getAllByRole('region', { name: 'Audios de la localización' })).toHaveLength(1);
});


it('elimina la localización seleccionada solo tras confirmar en su formulario', async () => {
  const remove = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(true);
  function Store() {
    const [records, setRecords] = useState(catalog);
    return <CatalogEditor catalog={records} section={sections.find((section) => section.key === 'locations')!}
      save={async () => { throw new Error('No se debe guardar'); }}
      removeRecord={async (_section, row) => {
        await remove(row);
        setRecords((current) => ({ ...current, locations: current.locations.filter((location) => location.id !== row) }));
        return true;
      }} />;
  }
  render(<Store />);
  const table = within(screen.getByRole('table', { name: 'Localizaciones' }));
  fireEvent.click(table.getByRole('button', { name: 'oficina' }));
  expect(screen.queryByRole('button', { name: 'Eliminar localización' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Editar registro' }));
  const form = within(screen.getByRole('form', { name: 'Editar registro' }));
  fireEvent.click(form.getByRole('button', { name: 'Eliminar localización' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Eliminar localización' }));
  expect(dialog.getByText(/«oficina».*fotografía y audios/)).toBeTruthy();
  fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(form.getByRole('button', { name: 'Eliminar localización' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar localización' }));
  await screen.findByText('Localización eliminada.');
  expect(remove).toHaveBeenCalledExactlyOnceWith(catalog.locations[1].id);
  expect(table.queryByRole('button', { name: 'oficina' })).toBeNull();
});


it('ordena numéricamente todo el catálogo antes de paginar y cambia el sentido al repetir la cabecera', () => {
  const categories = Array.from({ length: 14 }, (_, index) => ({
    id: 'category-' + index, slug: 'categoria-' + index, active: true, position: (index - 7) * 10,
  }));
  editor('categories', { ...catalog, categories });
  const table = within(screen.getByRole('table', { name: 'Categorías' }));
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  const header = table.getByRole('columnheader', { name: 'Orden' });
  const order = within(header).getByRole('button');
  fireEvent.click(order);
  expect(header.getAttribute('aria-sort')).toBe('ascending');
  expect(within(table.getAllByRole('row')[1]).getByRole('cell', { name: '-70' })).toBeTruthy();
  fireEvent.click(order);
  expect(header.getAttribute('aria-sort')).toBe('descending');
  expect(within(table.getAllByRole('row')[1]).getByRole('cell', { name: '60' })).toBeTruthy();
  expect(screen.getByText(/Página 1 de 2/)).toBeTruthy();
});

it('muestra las posiciones de los idiomas y las usa como orden inicial', () => {
  editor('languages', {
    ...catalog,
    languages: [{ ...catalog.languages[0], position: 20 }, { ...catalog.languages[1], position: 10 }],
  });
  const table = within(screen.getByRole('table', { name: 'Idiomas' }));
  expect(table.getByRole('columnheader', { name: 'Orden' }).getAttribute('aria-sort')).toBe('ascending');
  expect(within(table.getAllByRole('row')[1]).getByRole('button', { name: 'Árabe' })).toBeTruthy();
});

it('avisa si la categoría contiene localizaciones y conserva su ficha', () => {
  const remove = vi.fn().mockResolvedValue(true);
  editor('categories', catalog, remove);
  fireEvent.click(screen.getByRole('button', { name: 'Editar registro' }));
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar categoría' }));
  expect(screen.getByRole('alert').textContent).toContain('tiene localizaciones asignadas');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(remove).not.toHaveBeenCalled();
});

it('protege el idioma predeterminado de la guía en la edición', () => {
  const remove = vi.fn().mockResolvedValue(true);
  editor('languages', catalog, remove);
  fireEvent.click(screen.getByRole('button', { name: 'Español' }));
  fireEvent.click(screen.getByRole('button', { name: 'Editar registro' }));
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar idioma' }));
  expect(screen.getByRole('alert').textContent).toContain('predeterminado');
  expect(remove).not.toHaveBeenCalled();
});

it.each([
  ['location_translations', 'Eliminar texto de localización', 'Texto de localización eliminado.'],
  ['category_translations', 'Eliminar texto de categoría', 'Texto de categoría eliminado.'],
] as const)('elimina el texto de %s sin eliminar su ficha', async (key, label, success) => {
  const remove = vi.fn().mockResolvedValue(true);
  editor(key, { ...catalog, [key]: [{ id: 'text', name: 'Texto de prueba', language_id: 'spanish',
    location_id: 'live', category_id: 'services', status: 'published' }] }, remove);
  fireEvent.click(screen.getByRole('button', { name: 'Editar registro' }));
  fireEvent.click(screen.getByRole('button', { name: label }));
  const dialog = within(screen.getByRole('dialog', { name: label }));
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole('button', { name: label }));
  expect(await screen.findByText(success)).toBeTruthy();
  expect(remove).toHaveBeenCalledExactlyOnceWith(key, 'text');
});


it('ofrece doce iconos visuales y actualiza el símbolo al comienzo de la fila', async () => {
  const save = editor('categories');
  const table = within(screen.getByRole('table', { name: 'Categorías' }));
  const row = () => table.getByRole('button', { name: 'servicios' });
  expect(row().querySelector('svg.tabler-icon-building-bank')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Editar registro' }));
  fireEvent.click(screen.getByText('Icono · Automático'));
  const picker = within(screen.getByRole('group', { name: 'Icono' }));
  expect(picker.getAllByRole('radio')).toHaveLength(13);
  for (const name of ['Farmacia', 'Salud', 'Servicios', 'Ayuda social', 'Seguridad', 'Transporte', 'Educación',
    'Empleo', 'Básicas', 'Vivienda', 'Cultura', 'Comunicación']) {
    expect(picker.getByRole('radio', { name }).parentElement?.querySelector('svg')).toBeTruthy();
  }
  fireEvent.click(picker.getByRole('radio', { name: 'Farmacia' }));
  expect(screen.getByText('Icono · Farmacia')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Cambios guardados.');
  expect(save).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ icon: 'pharmacy' }));
  expect(row().querySelector('.admin-icon-preview')?.firstElementChild?.querySelector('svg.tabler-icon-pill')).toBeTruthy();
});

it('permite editar y vaciar el correo electrónico de una localización', async () => {
  const save = editor('locations', {
    ...catalog,
    locations: [{ ...catalog.locations[1], email: 'anterior@example.test' }],
  });
  expect(screen.getByText('anterior@example.test')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Editar registro' }));
  const email = screen.getByRole('textbox', { name: 'Correo electrónico' }) as HTMLInputElement;
  expect(email.type).toBe('email');
  expect(email.value).toBe('anterior@example.test');
  fireEvent.change(email, { target: { value: 'contacto@example.test' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByText('contacto@example.test')).toBeTruthy();
  expect(save).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ email: 'contacto@example.test' }));
  fireEvent.click(screen.getByRole('button', { name: 'Editar registro' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Correo electrónico' }), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Cambios guardados.');
  expect(save).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ email: null }));
});
