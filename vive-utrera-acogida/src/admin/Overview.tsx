import { useEffect, useMemo, useState } from 'react';
import { adminClient, errorMessage, readActiveAudio } from './api';
import { buildCoverage, type ActiveAudio, type TranslationCoverage } from './coverage';
import { adminLanguageLabel, type Catalog } from './catalog';
import { Pagination, RecordTable, pageSize } from './RecordTable';

type Client = NonNullable<typeof adminClient>;
type Filter = 'all' | 'missing' | 'pending' | 'review' | 'withoutAudio';

const statusLabel: Record<TranslationCoverage, string> = {
  published: 'Publicada',
  pending: 'Pendiente',
  review: 'En revisión',
  missing: 'Sin traducción',
  audioOnly: 'Solo audio',
};

export function Overview({ catalog, client, onOpenLocation }: {
  catalog: Catalog;
  client: Client;
  onOpenLocation: (id: string) => void;
}) {
  const [audios, setAudios] = useState<ActiveAudio[]>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [languageId, setLanguageId] = useState(catalog.languages.find((item) => item.is_default)?.id);
  const [filter, setFilter] = useState<Filter>('all');
  const [languagePage, setLanguagePage] = useState(1);
  const [locationPage, setLocationPage] = useState(1);
  const [locationId, setLocationId] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    readActiveAudio(client, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setAudios(rows);
    }).catch((reason) => {
      if (!controller.signal.aborted) setError(errorMessage(reason));
    });
    return () => controller.abort();
  }, [client, attempt]);

  const coverage = useMemo(() => buildCoverage(catalog, audios ?? []), [catalog, audios]);
  const selected = coverage.languages.find((row) => row.id === languageId) ?? coverage.languages[0];
  const rows = selected?.rows.filter((row) => filter === 'all'
    || (filter === 'withoutAudio' ? row.tracks === 0 : row.translation === filter)) ?? [];
  const currentPage = Math.min(locationPage, Math.max(1, Math.ceil(rows.length / pageSize)));
  const currentLanguagePage = Math.min(languagePage, Math.max(1, Math.ceil(coverage.languages.length / pageSize)));
  const pageRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const location = pageRows.find((row) => row.id === locationId) ?? pageRows[0];
  const locationColumns = [
    { title: 'Localización', cell: (row: typeof rows[number]) => row.name },
    { title: 'Categoría', cell: (row: typeof rows[number]) => row.category || '—' },
    { title: 'Estado de la ficha', cell: (row: typeof rows[number]) => row.published ? 'Publicada' : 'Borrador' },
    { title: 'Traducción', cell: (row: typeof rows[number]) => statusLabel[row.translation] },
    { title: 'Pistas activas', cell: (row: typeof rows[number]) => audios ? row.tracks : '—' },
  ];
  const showCounts = (counts: number, written: boolean) => written ? counts : '—';

  function chooseLanguage(id: string) {
    setLanguageId(id);
    setLanguagePage(Math.floor(coverage.languages.findIndex((row) => row.id === id) / pageSize) + 1);
    setLocationId(undefined);
    setLocationPage(1);
    setFilter('all');
  }

  return (
    <section className="admin-overview" aria-label="Panel principal">
      <h2>Panel principal</h2>
      <dl className="overview-totals">
        <div><dt>Fichas publicadas</dt><dd>{coverage.published}</dd></div>
        <div><dt>Fichas en borrador</dt><dd>{coverage.total - coverage.published}</dd></div>
        <div><dt>Idiomas activos</dt><dd>{catalog.languages.filter((item) => item.active).length}</dd></div>
      </dl>

      <div className="admin-list">
        <h2>Cobertura por idioma</h2>
        <p>Se incluyen las fichas publicadas y en borrador.</p>
        {error && (
          <div className="admin-feedback">
            <p role="alert">No se pudo consultar la cobertura de audio. {error}</p>
            <button className="button" type="button" onClick={() => {
              setError('');
              setAttempt((value) => value + 1);
            }}>Volver a intentar</button>
          </div>
        )}
        {audios === undefined && !error && <p role="status">Cargando cobertura de audio…</p>}
        {coverage.languages.length === 0 ? <p>Todavía no hay idiomas en el catálogo.</p> : (
            <>
              <RecordTable title="Cobertura por idioma" currentId={selected?.id}
                onSelect={({ id }) => { if (id !== selected?.id) chooseLanguage(id); }}
                rows={coverage.languages.slice((currentLanguagePage - 1) * pageSize, currentLanguagePage * pageSize)}
                columns={[
                  {
                    title: 'Idioma',
                    cell: ({ language }) => <span className="overview-language">
                      {adminLanguageLabel(language)}
                      {!language.active && <small>Inactivo</small>}
                      {!language.text_enabled && <small>Solo audio</small>}
                    </span>,
                  },
                  { title: 'Orden', cell: (row) => row.language.position ?? '—' },
                  { title: 'Textos publicados', cell: (row) => showCounts(row.published, Boolean(row.language.text_enabled)) },
                  { title: 'En revisión', cell: (row) => showCounts(row.review, Boolean(row.language.text_enabled)) },
                  { title: 'Pendientes', cell: (row) => showCounts(row.pending, Boolean(row.language.text_enabled)) },
                  { title: 'Sin traducción', cell: (row) => showCounts(row.missing, Boolean(row.language.text_enabled)) },
                  { title: 'Con audio activo', cell: (row) => audios ? row.withAudio : '—' },
                  { title: 'Sin audio activo', cell: (row) => audios ? row.rows.length - row.withAudio : '—' },
                ]} />
              <Pagination total={coverage.languages.length} page={currentLanguagePage} onPage={(next) => chooseLanguage(coverage.languages[(next - 1) * pageSize].id)} />
            </>
          )}
      </div>

      {selected && (
        <div className="admin-list">
          <h2>Detalle por localización</h2>
          <div className="overview-filters">
            <label className="admin-field">Idioma de la cobertura
              <select value={selected.id} onChange={(event) => chooseLanguage(event.target.value)}>
                {coverage.languages.map(({ id, language }) => <option key={id} value={id}>{adminLanguageLabel(language)}</option>)}
              </select>
            </label>
            <label className="admin-field">Filtrar cobertura
              <select value={filter} onChange={(event) => {
                setFilter(event.target.value as Filter);
                setLocationId(undefined);
                setLocationPage(1);
              }}>
                <option value="all">Todas las fichas</option>
                {selected.language.text_enabled && (
                  <>
                    <option value="missing">Sin traducción</option>
                    <option value="pending">Traducción pendiente</option>
                    <option value="review">Traducción en revisión</option>
                  </>
                )}
                <option value="withoutAudio" disabled={!audios}>Sin audio activo</option>
              </select>
            </label>
          </div>
          {rows.length === 0 ? <p>No hay fichas que coincidan con el filtro.</p> : (
            <>
              <RecordTable title="Cobertura de localizaciones" rows={pageRows} currentId={location?.id}
                onSelect={(row) => setLocationId(row.id)} columns={locationColumns} />
              <Pagination total={rows.length} page={currentPage} onPage={(next) => {
                setLocationPage(next);
                setLocationId(undefined);
              }} />
              {location && (
                <div className="overview-location">
                  <div className="admin-form-heading">
                    <h3>Ficha seleccionada</h3>
                    <button className="button" type="button" aria-label={'Abrir ' + location.name}
                      onClick={() => onOpenLocation(location.id)}>Abrir ficha</button>
                  </div>
                  <dl className="admin-record-values">
                    {locationColumns.map((column) => (
                      <div key={column.title}><dt>{column.title}</dt><dd>{column.cell(location)}</dd></div>
                    ))}
                  </dl>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
