import { useEffect, useMemo, useRef, useState } from 'react';
import {
  displayValue, upsertCatalogRow, type Catalog, type CatalogRow, type FieldValue, type RemovableSection, type Section,
} from './catalog';
import { adminClient, errorMessage } from './api';
import { CategoryIcon } from '../CategoryIcon';
import { AuditHistory } from './AuditHistory';
import { DetailTabs, type DetailTab } from './DetailTabs';
import { TranslationMeter, TranslationPanel, type SaveTranslation } from './TranslationPanel';
import { interfaceKeys, isTranslationTarget, translationCounts } from './translations';
import { LocationAudios } from './LocationAudios';
import { EntryForm } from './EntryForm';
import { ConfirmDialog } from './ConfirmDialog';
import { LocationPhoto } from './LocationPhoto';
import type { PhotoResult } from './photo';
import { Pagination, RecordTable, pageSize, type SortDirection } from './RecordTable';

interface Props {
  section: Section;
  initialId?: string;
  removeRecord?: (section: RemovableSection, id: string) => Promise<boolean>;
  client?: NonNullable<typeof adminClient>;
  saveTranslation?: SaveTranslation;
  changePhoto?: (row: CatalogRow, image: Blob | null) => Promise<PhotoResult>;
  catalog: Catalog;
  save: (row: CatalogRow | undefined, values: Record<string, FieldValue>) => Promise<CatalogRow>;
}

type Selection = { mode: 'read' | 'edit'; id: string } | { mode: 'new' } | null;
const collator = new Intl.Collator('es', { numeric: true });
const normalize = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es');

type Sort = { name: string; direction: SortDirection };
type CoverageFilter = 'all' | 'complete' | 'pending';
type Coverage = ReturnType<typeof translationCounts>;
const locationTabs: DetailTab[] = ['general', 'translations', 'audios', 'history'];
const translatedTabs: DetailTab[] = ['general', 'translations', 'history'];
const interfaceSummary = [
  { name: 'key', title: 'Identificador' },
  { name: 'value', title: 'Texto en español' },
];

const deletionOptions: Record<RemovableSection, { label: string; consequences?: string; success: string }> = {
  locations: { label: 'Eliminar localización', consequences: ' junto con sus traducciones, fotografía y audios', success: 'Localización eliminada.' },
  categories: { label: 'Eliminar categoría', consequences: ' junto con sus traducciones', success: 'Categoría eliminada.' },
  languages: { label: 'Eliminar idioma', consequences: ' junto con sus textos de localizaciones, categorías e interfaz', success: 'Idioma eliminado.' },
  location_translations: { label: 'Eliminar texto de localización', success: 'Texto de localización eliminado.' },
  category_translations: { label: 'Eliminar texto de categoría', success: 'Texto de categoría eliminado.' },
};

function listedRows(catalog: Catalog, section: Section, filter: string, sort?: Sort,
  coverage?: Coverage, coverageFilter: CoverageFilter = 'all') {
  const term = normalize(filter.trim());
  const entries = section.key === 'ui_translations' ? interfaceKeys(catalog) : catalog[section.key];
  return entries
    .filter((row) => {
      if (!coverage || coverageFilter === 'all') return true;
      const complete = (coverage.counts.get(row.id) ?? 0) === coverage.total;
      return coverageFilter === 'complete' ? complete : !complete;
    })
    .map((row) => ({ row, label: section.label(row, catalog) }))
    .filter(({ row, label }) => !term || normalize(label).includes(term)
      || section.summary.some(({ name }) => normalize(displayValue(name, section, row, catalog)).includes(term)))
    .map((entry) => ({
      ...entry,
      value: sort?.name === 'coverage' ? coverage?.counts.get(entry.row.id) ?? 0
        : sort && typeof entry.row[sort.name] === 'number' ? entry.row[sort.name]
        : sort ? displayValue(sort.name, section, entry.row, catalog) : entry.label,
    }))
    .sort((a, b) => {
      const comparison = typeof a.value === 'number' && typeof b.value === 'number'
        ? a.value - b.value : collator.compare(String(a.value), String(b.value));
      return (sort?.direction === 'descending' ? -comparison : comparison)
        || collator.compare(a.label, b.label) || collator.compare(a.row.id, b.row.id);
    })
    .map(({ row }) => row);
}

export function CatalogEditor({ section: config, catalog, save, saveTranslation, changePhoto, client, initialId, removeRecord }: Props) {
  const interfaceText = config.key === 'ui_translations';
  const section = useMemo(() => interfaceText
    ? { ...config, summary: interfaceSummary, label: (row: CatalogRow) => row.id }
    : config, [config, interfaceText]);
  const target = isTranslationTarget(section.key) ? section.key : undefined;
  const coverage = useMemo(() => target ? translationCounts(catalog, target) : undefined, [catalog, target]);
  const [tab, setTab] = useState<DetailTab>('general');
  const [coverageFilter, setCoverageFilter] = useState<CoverageFilter>('all');
  const [sort, setSort] = useState<Sort | undefined>(() => section.key === 'languages'
    ? { name: 'position', direction: 'ascending' } : undefined);
  const [selection, setSelection] = useState<Selection>(initialId ? { mode: 'read', id: initialId } : null);
  const [filter, setFilter] = useState('');
  const [requestedPage, setPage] = useState(() => {
    if (!initialId) return 1;
    const index = listedRows(catalog, section, '', sort, coverage).findIndex((entry) => entry.id === initialId);
    return index < 0 ? 1 : Math.floor(index / pageSize) + 1;
  });
  const [focusRequest, setFocusRequest] = useState(initialId ? 1 : 0);
  const [pending, setPending] = useState(false);
  const [translationPending, setTranslationPending] = useState(false);
  const locked = pending || translationPending;
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const deletion = section.key === 'ui_translations' ? undefined : deletionOptions[section.key];
  const locations = section.key === 'locations';
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);

  const rows = useMemo(() => listedRows(catalog, section, filter, sort, coverage, coverageFilter),
    [catalog, section, filter, sort, coverage, coverageFilter]);
  const mode = selection?.mode ?? 'read';
  const selectedId = selection && 'id' in selection ? selection.id : undefined;
  const visibleIndex = selectedId ? rows.findIndex((entry) => entry.id === selectedId) : -1;
  const page = visibleIndex < 0 ? Math.min(requestedPage, Math.max(1, Math.ceil(rows.length / pageSize)))
    : Math.floor(visibleIndex / pageSize) + 1;
  const pageRows = rows.slice((page - 1) * pageSize, page * pageSize);
  const selected = selectedId && (rows[visibleIndex] ?? (interfaceText ? interfaceKeys(catalog) : catalog[section.key])
    .find((entry) => entry.id === selectedId));
  const row = mode === 'new' ? undefined : selected || (mode === 'read' ? pageRows[0] : undefined);
  const recordName = row && section.label(row, catalog);
  const tabs = locations ? locationTabs : translatedTabs;

  useEffect(() => {
    if (focusRequest) heading.current?.focus();
  }, [focusRequest]);

  function open(next: Selection) {
    if (next?.mode === 'new') setTab('general');
    setSelection(next);
    setFocusRequest((value) => value + 1);
    setMessage('');
    setError('');
  }

  async function submit(values: Record<string, FieldValue>) {
    setPending(true);
    setError('');
    try {
      const saved = await save(row, values);
      const updated = upsertCatalogRow(catalog, section.key, saved);
      let index = listedRows(updated, section, filter, sort, coverage, coverageFilter).findIndex((entry) => entry.id === saved.id);
      if (index < 0) {
        setFilter('');
        setCoverageFilter('all');
        index = listedRows(updated, section, '', sort, coverage).findIndex((entry) => entry.id === saved.id);
      }
      setPage(Math.floor(index / pageSize) + 1);
      open({ mode: 'read', id: saved.id });
      setMessage('Cambios guardados.');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }

  function requestDelete() {
    if (section.key === 'categories' && catalog.locations.some((location) => location.category_id === row?.id)) {
      setError('Esta categoría tiene localizaciones asignadas. Muévelas a otra categoría antes de eliminarla.');
      return;
    }
    if (section.key === 'languages' && row?.is_default) {
      setError('El idioma predeterminado de la guía debe conservarse.');
      return;
    }
    setError('');
    setDeleteError('');
    setDeleting(true);
  }

  async function confirmDelete() {
    if (!row || !removeRecord || !deletion || section.key === 'ui_translations') return;
    setPending(true);
    setDeleteError('');
    try {
      const cleaned = await removeRecord(section.key, row.id);
      setDeleting(false);
      open(null);
      setMessage(cleaned ? deletion.success
        : 'Localización eliminada. Quedan archivos por retirar del alojamiento.');
    } catch (reason) {
      setDeleteError(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }

  const general = (
    <>
      {mode === 'read' && row && (
        <>
          {!interfaceText && <div className="admin-actions">
            <button type="button" className="button" disabled={pending}
              onClick={() => open({ mode: 'edit', id: row.id })}>Editar registro</button>
          </div>}
          <dl className="admin-record-values" aria-labelledby="record-heading">
            {(interfaceText ? interfaceSummary.map(({ name, title }) => ({ name, label: title })) : section.fields).map((field) => (
              <div key={field.name}>
                <dt>{field.label}</dt>
                <dd>{displayValue(field.name, section, row, catalog) || '—'}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {mode === 'read' && !row && <p>Selecciona un registro de la tabla.</p>}
      {mode !== 'read' && (
        <EntryForm key={row?.id ?? 'new'} section={section} catalog={catalog} row={row}
          saving={pending} serverError={error} save={submit}
          cancel={() => open(row ? { mode: 'read', id: row.id } : null)}
          remove={row && deletion && removeRecord ? { label: deletion.label, onClick: requestDelete } : undefined} />
      )}
      {locations && row && changePhoto && (
        <LocationPhoto key={'photo:' + row.id}
          path={typeof row.image_path === 'string' ? row.image_path : null}
          changePhoto={(image) => changePhoto(row, image)} />
      )}
    </>
  );

  return (
    <section className="admin-editor" aria-label={section.title}>
      <div className="admin-list">
        <div className="admin-form-heading">
          <h2>{section.title}</h2>
          {!interfaceText && <button type="button" className="button admin-primary" disabled={locked}
            onClick={() => open({ mode: 'new' })}>Nuevo registro</button>}
        </div>
        <div className="overview-filters">
          <label className="admin-field admin-filter">
            Filtrar registros
            <input type="search" disabled={locked} value={filter} onChange={(event) => {
              setFilter(event.target.value);
              setPage(1);
              if (mode === 'read') setSelection(null);
            }} />
          </label>
          {coverage && <label className="admin-field">
            Cobertura de traducciones
            <select disabled={locked} value={coverageFilter} onChange={(event) => {
              setCoverageFilter(event.target.value as CoverageFilter);
              setPage(1);
              if (mode === 'read') setSelection(null);
            }}>
              <option value="all">Todas las fichas</option>
              <option value="complete" disabled={!coverage.total}>Traducciones completas</option>
              <option value="pending" disabled={!coverage.total}>Traducciones pendientes</option>
            </select>
          </label>}
        </div>
        {rows.length === 0 ? <p>No hay registros que mostrar.</p> : (
          <RecordTable<CatalogRow> title={section.title} rows={pageRows} currentId={row?.id}
            onSelect={!locked ? (entry) => {
              if (row?.id === entry.id) return;
              setSelection({ mode: 'read', id: entry.id });
              setMessage('');
              setError('');
            } : undefined}
            columns={[...section.summary, ...(coverage ? [{ name: 'coverage', title: 'Traducciones' }] : [])].map(({ name, title }) => ({
              title,
              cell: (entry) => name === 'coverage' && coverage
                ? <TranslationMeter count={coverage.counts.get(entry.id) ?? 0} total={coverage.total} />
                : section.key === 'categories' && name === 'record' ? (
                  <span className="admin-icon-preview">
                    <CategoryIcon icon={typeof entry.icon === 'string' ? entry.icon : null} slug={String(entry.slug)} size={18} />
                    {displayValue(name, section, entry, catalog) || '—'}
                  </span>
                ) : displayValue(name, section, entry, catalog) || '—',
              sort: {
                direction: sort?.name === name ? sort.direction : undefined,
                disabled: locked,
                onClick: () => {
                  setSort({ name, direction: sort?.name === name && sort.direction === 'ascending' ? 'descending' : 'ascending' });
                  setPage(1);
                  if (mode === 'read') setSelection(null);
                },
              },
            }))} />
        )}
        <Pagination total={rows.length} page={page} disabled={locked} onPage={(value) => {
          setPage(value);
          if (mode === 'read') setSelection(null);
        }} />
        {message && <p role="status">{message}</p>}
        {error && mode === 'read' && <p role="alert">{error}</p>}
      </div>

      <div className="admin-form">
        <h2 ref={heading} tabIndex={-1} id="record-heading">
          {mode === 'new' ? 'Nuevo registro' : mode === 'edit' ? 'Editar registro' : 'Detalle del registro'}
          {mode === 'read' && target && recordName && <> · <bdi>{recordName}</bdi></>}
        </h2>
        {target && row ? (
          <DetailTabs tabs={tabs} active={tab} locked={mode === 'edit' || locked} onChange={(next) => {
            setTab(next);
            if (mode === 'read') setSelection({ mode: 'read', id: row.id });
          }}>
            {tab === 'general' && general}
            {tab === 'translations' && client && saveTranslation && (
              <TranslationPanel key={row.id} client={client} target={target} recordId={row.id} catalog={catalog}
                recordName={recordName ?? row.id} save={saveTranslation} remove={removeRecord} onBusyChange={setTranslationPending} />
            )}
            {tab === 'audios' && client && (
              <LocationAudios key={row.id} client={client} location={row.id} languages={catalog.languages} />
            )}
            {tab === 'history' && client && <AuditHistory key={row.id} client={client} target={target} recordId={row.id} />}
          </DetailTabs>
        ) : general}
      </div>
      {deleting && row && deletion && (
        <ConfirmDialog title={deletion.label} confirmLabel={deletion.label}
          pending={pending} error={deleteError} onConfirm={() => void confirmDelete()} onCancel={() => setDeleting(false)}>
          Se eliminará «{section.label(row, catalog)}»{deletion.consequences}.
        </ConfirmDialog>
      )}
    </section>
  );
}
