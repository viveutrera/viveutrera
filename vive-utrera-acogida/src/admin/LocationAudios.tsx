import { Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { adminClient, errorMessage } from './api';
import { audioSizeWarningBytes, formatDuration, readAudios, sendAudio, type AudioRow } from './audio';
import { adminLanguageLabel, type CatalogRow } from './catalog';
import { Pagination, RecordTable, pageSize } from './RecordTable';
import { ConfirmDialog } from './ConfirmDialog';

type Client = NonNullable<typeof adminClient>;

interface Props {
  client: Client;
  location: string;
  languages: CatalogRow[];
}

export function LocationAudios({ client, location, languages }: Props) {
  const [audios, setAudios] = useState<AudioRow[]>();
  const [selected, setSelected] = useState<string>();
  const [languageFilter, setLanguageFilter] = useState('');
  const [editing, setEditing] = useState<string | null>();
  const [requestedPage, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState<AudioRow>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    readAudios(client, location, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setAudios(rows);
    }).catch((reason) => {
      if (!controller.signal.aborted) setLoadError(errorMessage(reason));
    });
    return () => controller.abort();
  }, [client, location, attempt]);

  const visible = audios?.filter((entry) => !languageFilter || entry.language_id === languageFilter) ?? [];
  const page = Math.min(requestedPage, Math.max(1, Math.ceil(visible.length / pageSize)));
  const rows = visible.slice((page - 1) * pageSize, page * pageSize);
  const current = visible.find((entry) => entry.id === selected) ?? rows[0];
  const draft = audios?.find((entry) => entry.id === editing);
  const changing = editing !== undefined;
  const availableIds = new Set(audios?.filter((entry) => entry.active).map((entry) => entry.language_id));
  const orderedLanguages = [...languages].sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0));
  const activeLanguages = orderedLanguages.filter((entry) => entry.active);
  const availableLanguages = activeLanguages.filter((entry) => availableIds.has(entry.id)).map((entry) => entry.name_es);
  const pendingLanguages = activeLanguages.filter((entry) => !availableIds.has(entry.id)).map((entry) => entry.name_es);
  const languageName = (id: string) => {
    const language = languages.find((entry) => entry.id === id);
    return language ? adminLanguageLabel(language) : '—';
  };

  function select(row: AudioRow | undefined, edit = false) {
    setSelected(row?.id);
    setEditing(edit ? (row?.id ?? null) : undefined);
    setRemoving(undefined);
    setNotice('');
    setError('');
  }

  async function apply(row: AudioRow | undefined, operation: 'save' | 'remove', form?: FormData) {
    setPending(true);
    setError('');
    setNotice('');
    try {
      const result = await sendAudio(client, location, row, operation, form);
      const next = (audios ?? []).filter(({ id }) => id !== row?.id);
      if (result.audio) next.push(result.audio);
      next.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
      setAudios(next);
      select(result.audio ?? undefined);
      if (result.audio) {
        const language = result.audio.language_id;
        if (languageFilter && languageFilter !== language) setLanguageFilter('');
        const ordered = languageFilter === language ? next.filter((audio) => audio.language_id === language) : next;
        setPage(Math.floor(ordered.indexOf(result.audio) / pageSize) + 1);
      }
      setNotice(result.cleaned
        ? operation === 'save' ? 'Audio guardado.' : 'Audio eliminado.'
        : 'Se actualizó la ficha. Queda por retirar el archivo anterior del alojamiento.');
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="admin-form admin-audio" aria-label="Audios de la localización">
      <div className="admin-form-heading">
        <h2>Audios</h2>
        {audios && <button className="button" type="button" disabled={pending}
          onClick={() => select(undefined, true)}>Nuevo audio</button>}
      </div>
      {audios && audios.length > 0 && (
        <label className="admin-field admin-filter">Filtrar audios por idioma
          <select value={languageFilter} disabled={changing || pending} onChange={(event) => {
            setLanguageFilter(event.target.value);
            setPage(1);
            select(undefined);
          }}>
            <option value="">Todos los idiomas</option>
            {orderedLanguages.map((item) => <option key={item.id} value={item.id}>{adminLanguageLabel(item)}</option>)}
          </select>
        </label>
      )}
      {loadError ? (
        <div className="admin-feedback">
          <p role="alert">{loadError}</p>
          <button type="button" className="button" onClick={() => {
            setLoadError('');
            setAttempt((value) => value + 1);
          }}>Reintentar</button>
        </div>
      ) : !audios ? <p role="status">Cargando audios…</p>
        : audios.length === 0 ? <p>Esta localización todavía no tiene audios.</p>
        : visible.length === 0 ? <p>No hay audios para el idioma seleccionado.</p> : (
          <>
            <RecordTable title="Audios" rows={rows} currentId={current?.id}
              onSelect={pending ? undefined : (row) => {
                if (row.id !== current?.id || editing === null) select(row);
              }} columns={[
              { title: 'Título', cell: (row) => row.title },
              { title: 'Idioma', cell: (row) => languageName(row.language_id) },
              { title: 'Duración', cell: (row) => formatDuration(row.duration_seconds) },
              { title: 'Estado', cell: (row) => row.active ? 'Activo' : 'Inactivo' },
              { title: 'Orden', cell: (row) => row.position },
            ]} />
            <Pagination total={visible.length} page={page} onPage={(next) => {
              setPage(next);
              if (!changing) select(undefined);
            }} />
          </>
        )}
      {audios && activeLanguages.length > 0 && (
        <div>
          <p><strong>Con audio activo</strong> · {availableLanguages.join(', ') || 'Ningún idioma'}</p>
          {pendingLanguages.length > 0 && <p><strong>Sin audio activo</strong> · {pendingLanguages.join(', ')}</p>}
        </div>
      )}
      {changing ? (
        <AudioForm key={draft?.id ?? 'new'} row={draft} languages={orderedLanguages} pending={pending}
          cancel={() => select(draft)} save={(form) => apply(draft, 'save', form)}
          remove={draft ? () => { setError(''); setRemoving(draft); } : undefined} />
      ) : current && (
        <div className="admin-audio-detail">
          <div className="admin-form-heading">
            <strong>{current.title} · {languageName(current.language_id)}</strong>
            <button type="button" className="button" disabled={pending}
              onClick={() => select(current, true)}>Editar audio</button>
          </div>
          <audio controls preload="metadata" src={current.file_path} aria-label={current.title} />
          <p>{formatDuration(current.duration_seconds)} · {Math.ceil(current.file_size / 1024)} KiB · {current.active ? 'Activo' : 'Inactivo'} · Orden {current.position}</p>
          {current.description && <p>{current.description}</p>}
        </div>
      )}
      {removing && (
        <ConfirmDialog title="Eliminar audio" confirmLabel="Eliminar audio" pending={pending} error={error}
          onConfirm={() => void apply(removing, 'remove')}
          onCancel={() => { setRemoving(undefined); setError(''); }}>
          Se eliminará la grabación «{removing.title}» de esta localización.
        </ConfirmDialog>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && !removing && <p role="alert">{error}</p>}
    </section>
  );
}

interface FormProps {
  row?: AudioRow;
  languages: CatalogRow[];
  pending: boolean;
  cancel: () => void;
  remove?: () => void;
  save: (form: FormData) => Promise<void>;
}

function AudioForm({ row, languages, pending, cancel, save, remove }: FormProps) {
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [error, setError] = useState('');

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!file && (!row || form.get('language') !== row.language_id)) {
      setError('Selecciona una grabación para el idioma elegido.');
      return;
    }
    form.set('active', form.has('active') ? 'true' : 'false');
    form.delete('audio');
    if (file) form.set('audio', file);
    setError('');
    void save(form);
  }

  return (
    <form className="admin-audio-detail" onSubmit={submit} aria-label={row ? 'Editar grabación' : 'Nueva grabación'}>
      <fieldset disabled={pending}>
        <label className="admin-field">Idioma
          <select name="language" required defaultValue={row?.language_id ?? ''}>
            <option value="">Seleccionar idioma</option>
            {languages.map((language) => <option key={language.id} value={language.id}>{adminLanguageLabel(language)}</option>)}
          </select>
        </label>
        <label className="admin-field">Título
          <input name="title" defaultValue={row?.title} maxLength={160} required />
        </label>
        <label className="admin-field">Descripción
          <textarea name="description" rows={2} defaultValue={row?.description ?? ''} maxLength={2000} />
        </label>
        <label className="admin-field">Orden
          <input name="position" type="number" min={0} max={2147483647} defaultValue={row?.position ?? 0} required />
        </label>
        <label className="admin-check"><input type="checkbox" name="active" defaultChecked={row?.active} /> Activo en la guía</label>
        <label className="admin-field">{row ? 'Archivo de sustitución' : 'Archivo de audio'}
          <input type="file" name="audio" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.webm"
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              setPreview(undefined);
              setError('');
              setFile(chosen);
            }} />
        </label>
        {file && file.size > audioSizeWarningBytes && (
          <p role="status">Este audio pesa más de 5 MB y puede tardar más en subirse o descargarse.</p>
        )}
        <p>Si el alojamiento no dispone de conversión, selecciona un archivo MP3.</p>
        {(preview || row?.file_path) && (
          <audio controls preload="metadata" src={preview ?? row?.file_path} aria-label="Previsualización de la grabación" />
        )}
        {error && <p role="alert">{error}</p>}
        <div className="admin-actions">
          <button className="button admin-primary" type="submit">{pending ? 'Guardando audio…' : 'Guardar audio'}</button>
          <button className="button" type="button" onClick={cancel}>Cancelar edición de audio</button>
          {remove && <button className="button admin-danger" type="button" onClick={remove}>
            <Trash2 size={18} aria-hidden="true" /> Eliminar audio
          </button>}
        </div>
      </fieldset>
    </form>
  );
}
