import { useEffect, useState } from 'react';
import { adminClient, errorMessage } from './api';
import { translationTargets, type TranslationTarget } from './translations';
import { sections } from './catalog';
import { Pagination, RecordTable, pageSize } from './RecordTable';

type Client = NonNullable<typeof adminClient>;
interface AuditRow {
  id: string;
  user_id: string | null;
  entity_type: string;
  entity_id: string;
  action: string;
  details: unknown;
  created_at: string;
}

const formatDate = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
const actions: Record<string, string> = { insert: 'Alta', update: 'Edición', delete: 'Eliminación' };
const entities: Record<string, string> = Object.fromEntries(
  sections.map(({ key, title }) => [`acogida_${key}`, title]),
);
entities.acogida_admins = 'Administradores';
entities.acogida_location_audios = 'Audios';

const activity = (row: AuditRow) => actions[row.action] ?? row.action;
const entity = (row: AuditRow) => entities[row.entity_type] ?? row.entity_type;
const when = (row: AuditRow) => <time dateTime={row.created_at}>{formatDate.format(new Date(row.created_at))}</time>;

function auditCondition(target: TranslationTarget, id: string) {
  const value = JSON.stringify(id);
  const field = translationTargets[target].field;
  const details = 'or(details->before->>' + field + '.eq.' + value + ',details->after->>' + field + '.eq.' + value + ')';
  if (target === 'ui_translations') return 'and(entity_type.eq.acogida_ui_translations,' + details + ')';

  const own = 'and(entity_type.eq.acogida_' + target + ',entity_id.eq.' + value + ')';
  const children = target === 'locations' ? '(acogida_location_translations,acogida_location_audios)' : '(acogida_category_translations)';
  return own + ',and(entity_type.in.' + children + ',' + details + ')';
}

export function AuditHistory({ client, target, recordId }: { client: Client; target?: TranslationTarget; recordId?: string }) {
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState<string>();
  const [result, setResult] = useState<{ page: number; total: number; records: AuditRow[] }>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const rows = result?.page === page ? result.records : undefined;
  const row = rows?.find((record) => record.id === selection) ?? rows?.[0];

  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      const from = (page - 1) * pageSize;
      let query = client.from('acogida_audit_log')
        .select('id,user_id,entity_type,entity_id,action,details,created_at', { count: 'exact' })
      if (target && recordId) query = query.or(auditCondition(target, recordId));
      const { data, count, error } = await query.order('created_at', { ascending: false }).order('id')
        .range(from, from + pageSize - 1).abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      if (error) setError(errorMessage(error));
      else setResult({ page, total: count ?? 0, records: data ?? [] });
    }
    void read().catch((reason) => {
      if (!controller.signal.aborted) setError(errorMessage(reason));
    });
    return () => controller.abort();
  }, [client, page, attempt, target, recordId]);

  return (
    <section className="admin-editor" aria-label="Historial de cambios">
      <div className="admin-list">
        <h2>Historial de cambios</h2>
        {error ? (
          <div className="admin-feedback">
            <p role="alert">{error}</p>
            <button type="button" className="button" onClick={() => {
              setError('');
              setAttempt((value) => value + 1);
            }}>Volver a intentar</button>
          </div>
        ) : !rows ? <p role="status">Cargando historial…</p>
          : rows.length === 0 ? <p>Todavía no hay cambios registrados.</p> : (
            <RecordTable title="Cambios registrados" rows={rows} currentId={row?.id}
              onSelect={(item) => setSelection(item.id)} columns={[
              { title: 'Fecha', cell: when },
              { title: 'Acción', cell: activity },
              { title: 'Apartado', cell: entity },
              { title: 'Origen', cell: (item) => item.user_id ? 'Cuenta autenticada' : 'Base de datos' },
            ]} />
          )}
        {result && <Pagination total={result.total} page={page} onPage={(next) => {
          setSelection(undefined);
          setError('');
          setPage(next);
        }} />}
      </div>
      {row && (
        <div className="admin-form admin-history">
          <h2>Detalle del cambio</h2>
          <dl className="admin-record-values">
            <div><dt>Fecha</dt><dd>{when(row)}</dd></div>
            <div><dt>Acción</dt><dd>{activity(row)}</dd></div>
            <div><dt>Apartado</dt><dd>{entity(row)}</dd></div>
            <div><dt>Registro</dt><dd>{row.entity_id}</dd></div>
            <div><dt>Usuario</dt><dd>{row.user_id ?? 'Base de datos'}</dd></div>
          </dl>
          <pre>{JSON.stringify(row.details, null, 2)}</pre>
        </div>
      )}
    </section>
  );
}
