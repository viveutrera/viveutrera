import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { AuditHistory } from '../src/admin/AuditHistory';

vi.mock('../src/admin/api', () => ({ errorMessage: () => 'Error' }));
afterEach(cleanup);

it('pagina el historial completo y muestra debajo el detalle seleccionado en solo lectura', async () => {
  const records = Array.from({ length: 62 }, (_, index) => ({
    id: String(index),
    user_id: null,
    entity_type: 'acogida_categories',
    entity_id: `registro-${index}`,
    action: 'update',
    details: { after: { position: index } },
    created_at: '2026-11-22T10:00:00Z',
  }));
  const range = vi.fn((from: number, to: number) => ({
    abortSignal: async () => ({ data: records.slice(from, to + 1), error: null, count: records.length }),
  }));
  const query = {
    select: vi.fn(() => query),
    order: vi.fn(() => query),
    range,
  };
  const client = { from: () => query } as unknown as ComponentProps<typeof AuditHistory>['client'];
  render(<AuditHistory client={client} />);

  const first = within(await screen.findByRole('table', { name: 'Cambios registrados' }));
  expect(first.getAllByRole('row')).toHaveLength(11);
  expect(screen.getByText(/Página 1 de 7/)).toBeTruthy();
  expect(screen.getByText('registro-0')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  const second = within(await screen.findByRole('table', { name: 'Cambios registrados' }));
  expect(range.mock.calls).toEqual([[0, 9], [10, 19]]);
  expect(second.queryByRole('columnheader', { name: 'Detalle' })).toBeNull();
  fireEvent.click(within(second.getAllByRole('row')[3]).getByRole('cell', { name: 'Edición' }));
  expect(screen.getByText('registro-12')).toBeTruthy();
  expect(screen.queryByRole('form')).toBeNull();
});


it.each([
  ['locations', 'office', 'location_id', 'acogida_location_audios'],
  ['categories', 'services', 'category_id', 'acogida_category_translations'],
  ['ui_translations', 'home.search', 'key', 'acogida_ui_translations'],
] as const)('acota el historial de %s, incluidas las bajas', async (target, recordId, field, childTable) => {
  const row = {
    id: 'audit', entity_id: 'deleted-row', entity_type: childTable, action: 'delete',
    created_at: '2026-11-25T10:00:00Z', user_id: null, details: { before: { [field]: recordId }, after: null },
  };
  const condition = vi.fn();
  const query = {
    select: () => query,
    or: (filter: string) => { condition(filter); return query; },
    order: () => query,
    range: () => query,
    abortSignal: async () => ({ data: [row], count: 1, error: null }),
  };
  const client = { from: () => query } as unknown as ComponentProps<typeof AuditHistory>['client'];
  render(<AuditHistory client={client} target={target} recordId={recordId} />);

  expect(await screen.findByText('deleted-row')).toBeTruthy();
  const [filter] = condition.mock.calls[0];
  expect(filter).toContain(childTable);
  expect(filter).toContain('details->before->>' + field + '.eq.' + JSON.stringify(recordId));
  expect(filter).toContain('details->after->>' + field + '.eq.' + JSON.stringify(recordId));
});
