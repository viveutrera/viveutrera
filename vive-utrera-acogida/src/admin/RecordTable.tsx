import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { ReactNode } from 'react';

export const pageSize = 10;

export type SortDirection = 'ascending' | 'descending';

interface Column<Row> {
  title: string;
  cell: (row: Row) => ReactNode;
  sort?: { direction?: SortDirection; disabled: boolean; onClick: () => void };
}

export function RecordTable<Row extends { id: string }>({
  title, columns, rows, currentId, onSelect,
}: {
  title: string;
  columns: Column<Row>[];
  rows: Row[];
  currentId?: string;
  onSelect?: (row: Row) => void;
}) {
  return (
    <div className="admin-table-scroll" role="region" aria-label={title} tabIndex={0}>
      <table className="admin-table">
        <caption className="sr-only">{title}</caption>
        <thead>
          <tr>
            {columns.map(({ title, sort }) => {
              const Icon = sort?.direction === 'ascending' ? ArrowUp : sort?.direction === 'descending' ? ArrowDown : ArrowUpDown;
              return (
                <th key={title} scope="col" aria-sort={sort?.direction}>
                  {sort ? (
                    <button className="admin-table-sort" type="button" disabled={sort.disabled} onClick={sort.onClick}>
                      {title} <Icon size={15} aria-hidden="true" />
                    </button>
                  ) : title}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-current={currentId === row.id || undefined}
              data-selectable={Boolean(onSelect) || undefined} onClick={onSelect && (() => onSelect(row))}>
              {columns.map((column, index) => index === 0
                ? <th key={column.title} scope="row">
                    {onSelect ? (
                      <button className="admin-row-select" type="button" aria-pressed={row.id === currentId}>
                        {column.cell(row)}
                      </button>
                    ) : column.cell(row)}
                  </th>
                : <td key={column.title}>{column.cell(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ total, page, onPage, disabled = false }: {
  total: number;
  page: number;
  onPage: (page: number) => void;
  disabled?: boolean;
}) {
  const last = Math.ceil(total / pageSize);
  if (last <= 1) return null;
  const firstRow = (page - 1) * pageSize + 1;
  const lastRow = Math.min(page * pageSize, total);

  return (
    <nav className="admin-pagination" aria-label="Paginación de registros">
      <button className="button" type="button" disabled={disabled || page === 1} onClick={() => onPage(page - 1)}>Anterior</button>
      <span role="status">Página {page} de {last} · {firstRow}–{lastRow} de {total}</span>
      <button className="button" type="button" disabled={disabled || page === last} onClick={() => onPage(page + 1)}>Siguiente</button>
    </nav>
  );
}
