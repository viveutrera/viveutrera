import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { Overview } from '../src/admin/Overview';
import type { Catalog } from '../src/admin/catalog';

const mocks = vi.hoisted(() => ({ readActiveAudio: vi.fn() }));
vi.mock('../src/admin/api', () => ({ ...mocks, errorMessage: (reason: Error) => reason.message }));
afterEach(cleanup);

const catalog: Catalog = {
  languages: [
    { id: 'es', name_es: 'Español', position: 1, active: true, text_enabled: true, is_default: true },
    { id: 'ar', name_es: 'Árabe', position: 2, active: true, text_enabled: false, icon: '🌐' },
  ],
  locations: [
    { id: '1', slug: 'salud', category_id: 'services', status: 'published' },
    { id: '2', slug: 'ayuntamiento', category_id: 'services', status: 'draft' },
    { id: '3', slug: 'biblioteca', category_id: 'services', status: 'draft' },
    { id: '4', slug: 'estacion', category_id: 'services', status: 'published' },
    { id: 'old', slug: 'archivado', category_id: 'services', status: 'archived' },
  ],
  categories: [{ id: 'services', slug: 'servicios' }],
  location_translations: [
    { id: '1', location_id: '1', language_id: 'es', status: 'published', name: 'Centro de salud' },
    { id: '2', location_id: '2', language_id: 'es', status: 'review', name: 'Ayuntamiento' },
    { id: '3', location_id: '3', language_id: 'es', status: 'pending', name: 'Biblioteca' },
  ],
  category_translations: [],
  ui_translations: [],
};

it('distingue traducciones inexistentes, en revisión y pendientes y trata el árabe como solo audio', async () => {
  mocks.readActiveAudio.mockResolvedValue([
    { location_id: '1', language_id: 'ar' },
    { location_id: '1', language_id: 'ar' },
    { location_id: 'old', language_id: 'ar' },
  ]);
  const open = vi.fn();
  render(<Overview catalog={catalog} client={{} as ComponentProps<typeof Overview>['client']} onOpenLocation={open} />);

  const detail = within(screen.getByRole('table', { name: 'Cobertura de localizaciones' }));
  expect(detail.getAllByRole('row')).toHaveLength(5);
  fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar cobertura' }), { target: { value: 'review' } });
  expect(detail.getAllByRole('row')).toHaveLength(2);
  const review = detail.getByRole('row', { name: /Ayuntamiento/ });
  expect(within(review).getByRole('cell', { name: 'En revisión' })).toBeTruthy();
  expect(detail.queryByRole('columnheader', { name: 'Acciones' })).toBeNull();
  fireEvent.click(within(review).getByRole('button', { name: 'Ayuntamiento' }));
  fireEvent.click(screen.getByRole('button', { name: 'Abrir Ayuntamiento' }));
  expect(open).toHaveBeenCalledExactlyOnceWith('2');

  const summary = within(screen.getByRole('table', { name: 'Cobertura por idioma' }));
  fireEvent.click(summary.getByRole('button', { name: /Árabe/ }));
  expect(screen.getByRole('option', { name: '🌐 Árabe' })).toBeTruthy();
  expect(screen.queryByRole('option', { name: 'Sin traducción' })).toBeNull();
  const covered = detail.getByRole('row', { name: /Centro de salud/ });
  expect(within(covered).getByRole('cell', { name: 'Solo audio' })).toBeTruthy();
  expect(await within(covered).findByRole('cell', { name: '2' })).toBeTruthy();

  fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar cobertura' }), { target: { value: 'withoutAudio' } });
  expect(detail.queryByRole('row', { name: /Centro de salud/ })).toBeNull();
  expect(detail.getAllByRole('row')).toHaveLength(4);
});

it('mantiene la cobertura de textos disponible si falla la consulta de audios', async () => {
  mocks.readActiveAudio.mockRejectedValue(new Error('Sin conexión'));
  render(<Overview catalog={catalog} client={{} as ComponentProps<typeof Overview>['client']} onOpenLocation={vi.fn()} />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar cobertura' }), { target: { value: 'missing' } });
  const detail = within(screen.getByRole('table', { name: 'Cobertura de localizaciones' }));
  expect(detail.getAllByRole('row')).toHaveLength(2);
  expect(detail.getByRole('row', { name: /estacion/ })).toBeTruthy();
});
