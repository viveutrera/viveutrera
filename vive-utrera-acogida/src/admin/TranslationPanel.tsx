import { CircleCheck, CircleDashed, Clock3, FilePenLine } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { errorMessage, readTranslations, type adminClient } from './api';
import { adminLanguageLabel, type Catalog, type CatalogRow, type FieldValue, type RemovableSection } from './catalog';
import { ConfirmDialog } from './ConfirmDialog';
import { EntryForm } from './EntryForm';
import {
  spanishLanguage, translationIsPublished, translationSection, translationTargets, writtenLanguages,
  type TranslationSection, type TranslationTarget,
} from './translations';
import { RecordTable } from './RecordTable';

export function TranslationMeter({ count, total }: { count: number; total: number }) {
  const label = count + ' de ' + total;
  return (
    <div className="admin-translation-meter">
      <span>{label}</span>
      {total > 0 && <progress max={total} value={count} aria-label="Cobertura de traducciones" />}
    </div>
  );
}

const statuses = {
  missing: { label: 'Sin traducir', icon: CircleDashed },
  pending: { label: 'Pendiente', icon: FilePenLine },
  review: { label: 'En revisión', icon: Clock3 },
  published: { label: 'Publicada', icon: CircleCheck },
  available: { label: 'Disponible', icon: CircleCheck },
} as const;

function TranslationStatus({ target, row }: { target: TranslationTarget; row?: CatalogRow }) {
  const status = !row ? 'missing' : translationIsPublished(target, row)
    ? target === 'locations' ? 'published' : 'available'
    : row.status === 'review' ? 'review' : 'pending';
  const { label, icon: Icon } = statuses[status];
  return <span className="admin-translation-status" data-status={status}><Icon size={16} aria-hidden="true" />{label}</span>;
}

export type SaveTranslation = (section: TranslationSection, row: CatalogRow | undefined,
  values: Record<string, FieldValue>) => Promise<CatalogRow>;
type RemoveRecord = (section: RemovableSection, id: string) => Promise<boolean>;

export function TranslationPanel({ client, target, recordId, recordName, catalog, save, remove, onBusyChange }: {
  client: NonNullable<typeof adminClient>;
  target: TranslationTarget;
  recordId: string;
  recordName: string;
  catalog: Catalog;
  save: SaveTranslation;
  remove?: RemoveRecord;
  onBusyChange: (busy: boolean) => void;
}) {
  const [records, setRecords] = useState<CatalogRow[]>();
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [showInactive, setShowInactive] = useState(false);
  const [editingId, setEditingId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const headingId = useId();
  const formHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (editingId) formHeading.current?.focus();
  }, [editingId]);

  useEffect(() => {
    const controller = new AbortController();
    readTranslations(client, target, recordId, controller.signal).then((data) => {
      if (!controller.signal.aborted) setRecords(data);
    }).catch((reason) => {
      if (!controller.signal.aborted) setLoadError(errorMessage(reason));
    });
    return () => controller.abort();
  }, [client, target, recordId, attempt]);

  const { key, field, text } = translationTargets[target];
  const fields = translationSection(target);
  const section = { ...fields, fields: fields.fields.filter(({ name }) => name !== field && name !== 'language_id') };
  const translations = new Map((records ?? []).map((row) => [row.language_id, row]));
  const languages = writtenLanguages(catalog);
  const active = languages.filter((language) => language.active);
  const count = active.filter(({ id }) => translationIsPublished(target, translations.get(id))).length;
  const editing = languages.find(({ id }) => id === editingId);
  const current = translations.get(editingId ?? '');
  const spanish = spanishLanguage(catalog);
  const original = spanish && spanish.id !== editingId ? translations.get(spanish.id) : undefined;
  const deleteLabel = target === 'locations' ? 'Eliminar texto de localización' : 'Eliminar texto de categoría';

  function edit(id?: string) {
    setEditingId(id);
    setError('');
    setNotice('');
  }

  async function submit(values: Record<string, FieldValue>) {
    if (!editing) return;
    setBusy(true);
    onBusyChange(true);
    setError('');
    try {
      const result = await save(key, current, { ...values, ...(!current && { [field]: recordId, language_id: editing.id }) });
      setRecords((previous) => [...(previous ?? []).filter((item) => item.id !== result.id), result]);
      edit();
      setNotice('Traducción guardada.');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  async function confirmDelete() {
    if (!current || !remove || key === 'ui_translations') return;
    setBusy(true);
    onBusyChange(true);
    setError('');
    try {
      await remove(key, current.id);
      setRecords((previous) => previous?.filter((item) => item.id !== current.id));
      setDeleting(false);
      edit();
      setNotice('Traducción eliminada.');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <section className="admin-translation-panel" aria-label="Traducciones">
      <h3>Traducciones · <bdi>{recordName}</bdi></h3>
      {loadError ? (
        <div className="admin-feedback">
          <p role="alert">No se pudieron cargar las traducciones. {loadError}</p>
          <button type="button" className="button" onClick={() => {
            setLoadError('');
            setAttempt((value) => value + 1);
          }}>Reintentar</button>
        </div>
      ) : !records ? <p role="status">Cargando traducciones…</p> : (
        <>
          <TranslationMeter count={count} total={active.length} />
          {languages.some((language) => !language.active) && (
            <label className="admin-check"><input type="checkbox" checked={showInactive} disabled={Boolean(editing)}
              onChange={(event) => setShowInactive(event.target.checked)} /> Mostrar idiomas inactivos</label>
          )}
          {active.length === 0 && <p>No hay idiomas activos para textos escritos.</p>}
          {(showInactive ? languages : active).length > 0 && (
            <RecordTable title="Traducciones por idioma" rows={showInactive ? languages : active} currentId={editingId}
              columns={[
                { title: 'Idioma', cell: (language) => <>{adminLanguageLabel(language)}{!language.active && ' · Inactivo'}</> },
                { title: target === 'ui_translations' ? 'Texto traducido' : 'Nombre traducido', cell: (language) =>
                  <bdi lang={String(language.code ?? '')}>{translations.get(language.id)?.[text] || '—'}</bdi> },
                { title: 'Estado', cell: ({ id }) => <TranslationStatus target={target} row={translations.get(id)} /> },
                { title: 'Acción', cell: (language) => {
                  const label = translations.has(language.id) ? 'Editar' : 'Traducir';
                  return <button className="button" type="button" aria-label={label + ' ' + adminLanguageLabel(language)}
                    disabled={busy || Boolean(editing)} onClick={() => edit(language.id)}>{label}</button>;
                } },
              ]} />
          )}
          {editing && (
            <div className="admin-form">
              <h3 id={headingId} ref={formHeading} tabIndex={-1}>{current ? 'Editar traducción' : 'Nueva traducción'} · {adminLanguageLabel(editing)}</h3>
              <p>{recordName}</p>
              {original && (
                <details open className="admin-translation-reference">
                  <summary>Referencia en español</summary>
                  <dl className="admin-record-values" lang="es">
                    {section.fields.filter(({ name }) => name !== 'status' && original[name]).map(({ name, label }) => (
                      <div key={name}><dt>{label}</dt><dd dir="auto">{original[name]}</dd></div>
                    ))}
                  </dl>
                </details>
              )}
              <EntryForm key={editing.id} section={section} catalog={catalog} row={current}
                headingId={headingId} language={String(editing.code ?? '')} saving={busy} serverError={deleting ? '' : error}
                cancel={() => edit()} save={submit} remove={current && remove && key !== 'ui_translations'
                  ? { label: deleteLabel, onClick: () => { setError(''); setDeleting(true); } } : undefined} />
            </div>
          )}
          {deleting && current && (
            <ConfirmDialog title={deleteLabel} confirmLabel={deleteLabel} pending={busy} error={error}
              onConfirm={() => void confirmDelete()} onCancel={() => { setDeleting(false); setError(''); }}>
              Se eliminará la traducción de <bdi>{recordName}</bdi> en {editing && adminLanguageLabel(editing)}.
            </ConfirmDialog>
          )}
          {notice && <p role="status">{notice}</p>}
        </>
      )}
    </section>
  );
}
