import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { LoadingState } from '../../components/ui/States';
import { blogRepository } from '../../data/blogRepository';
import { blogExcerpt } from '../../lib/blogContent';
import { publicPath } from '../../lib/routing';
import { supabase } from '../../lib/supabase';
import { activatePush, pushSupport } from '../../lib/webPush';

type Status = 'draft' | 'scheduled' | 'sending' | 'sent' | 'partial' | 'failed' | 'cancelled';
type Job = {
  id: string;
  title: string;
  body: string;
  url: string | null;
  image: string | null;
  icon: string | null;
  actions: { title: string; url: string | null }[];
  status: Status;
  target_subscription_id: string | null;
  scheduled_at: string | null;
  sent_at: string | null;
  recipients: number;
  accepted: number;
  failed: number;
  expired: number;
  unknown: number;
};

type Dashboard = {
  stats: { total: number; active: number; expired: number; sent: number };
  history: Job[];
  total: number;
};

type Form = {
  id: string;
  title: string;
  body: string;
  url: string;
  image: string;
  icon: string | null;
  actions: Job['actions'];
  target: string | null;
  date: string;
};

const statuses: Record<Status, string> = {
  draft: 'Borrador', scheduled: 'En cola', sending: 'Enviando', sent: 'Enviado',
  partial: 'Parcial', failed: 'Sin envíos aceptados', cancelled: 'Cancelado'
};

const maxTitleLength = 100;

function blank(): Form {
  return { id: crypto.randomUUID(), title: '', body: '', url: '', image: '', icon: null, actions: [], target: null, date: '' };
}

function localDate(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function displayDate(value: string | null) {
  return value ? new Date(value).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—';
}

async function invoke<T>(body: object) {
  if (!supabase) throw new Error('Configura Supabase para gestionar avisos.');
  const result = await supabase.functions.invoke<T>('send-push-notification', { body });
  if (result.error) {
    const response = result.error.context;
    if (response instanceof Response) {
      const problem = await response.json().catch(() => null) as { error?: string; message?: string } | null;
      if (problem?.error || problem?.message) throw new Error(problem.error ?? problem.message);
    }
    throw new Error('No se pudo acceder al servicio de avisos. Revisa la conexión y la configuración de Supabase.');
  }
  return result.data as T;
}

function assetPreview(value: string | null) {
  return value && /^\/(?:brand|media|images)\/[a-zA-Z0-9_.~/-]+$/.test(value) && !/(?:^|\/)\.{1,2}(?:\/|$)/.test(value)
    ? publicPath(value) : undefined;
}

export function AdminNotifications() {
  const { key, search } = useLocation();
  const blogSlug = new URLSearchParams(search).get('noticia');
  return <NotificationEditor key={blogSlug ? key : 'default'} blogSlug={blogSlug} />;
}

function NotificationEditor({ blogSlug }: { blogSlug: string | null }) {
  const [form, setForm] = useState(blank);
  const [preparing, setPreparing] = useState(Boolean(blogSlug));
  const [sourceError, setSourceError] = useState('');
  const [dashboard, setDashboard] = useState<Dashboard>();
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmation, setConfirmation] = useState<'send' | 'schedule' | Job>();
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const editor = useRef<HTMLFormElement>(null);
  const testId = useRef<string>();
  const loadingVersion = useRef(0);
  const invalidateLoads = useCallback(() => { loadingVersion.current++; }, []);

  const load = useCallback(async (currentPage: number) => {
    const version = ++loadingVersion.current;
    try {
      const data = await invoke<Dashboard>({ action: 'list', page: currentPage });
      if (version === loadingVersion.current) setDashboard(data);
    } catch (problem) {
      if (version === loadingVersion.current) setError(problem instanceof Error ? problem.message : 'Error al cargar los avisos.');
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;
    void load(page);
    const interval = window.setInterval(() => { if (!document.hidden) void load(page); }, 20000);
    return () => { window.clearInterval(interval); invalidateLoads(); };
  }, [invalidateLoads, load, page]);

  useEffect(() => {
    if (pushSupport() !== 'supported') return;
    let mounted = true;
    const update = async () => {
      const ready = await navigator.serviceWorker.ready;
      const current = await ready.pushManager.getSubscription();
      if (mounted) { setRegistration(ready); setSubscription(current); }
    };
    void update().catch(() => undefined);
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!blogSlug || !supabase) return;
    let active = true;
    blogRepository.bySlug(blogSlug).then((post) => {
      if (!active) return;
      if (!post) {
        setSourceError('La noticia ya no está publicada o no existe.');
        return;
      }
      const title = post.title.replace(/\s+/gu, ' ').trim();
      const clipped = title.slice(0, maxTitleLength - 1).replace(/[\uD800-\uDBFF]$/u, '').trimEnd();
      setForm((current) => ({
        ...current,
        title: title.length > maxTitleLength ? clipped + '…' : title,
        body: blogExcerpt(post.content),
        url: '/blog/' + post.slug
      }));
      setNotice('Aviso preparado para revisar.');
    }).catch(() => {
      if (active) setSourceError('No se pudo cargar la noticia para preparar el aviso.');
    }).finally(() => {
      if (active) setPreparing(false);
    });
    return () => { active = false; };
  }, [blogSlug]);

  function change<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function edit(job: Job, reuse: boolean) {
    setForm({
      id: reuse ? crypto.randomUUID() : job.id, title: job.title, body: job.body,
      target: reuse ? null : job.target_subscription_id,
      url: job.url ?? '', image: job.image ?? '', icon: job.icon, actions: job.actions,
      date: !reuse && job.scheduled_at && new Date(job.scheduled_at) > new Date() ? localDate(job.scheduled_at) : ''
    });
    editor.current?.querySelector('input')?.focus();
  }

  function validate(schedule = false) {
    if (!editor.current?.reportValidity()) return false;
    if (!form.title.trim() || !form.body.trim()) { setError('Completa el título y el mensaje.'); return false; }
    if (schedule && (!form.date || !(new Date(form.date).getTime() > Date.now()))) {
      setError('Indica una fecha y hora de envío futura.');
      return false;
    }
    return true;
  }

  async function submit(action: 'draft' | 'send' | 'schedule' | 'test') {
    if (busy || !validate(action === 'schedule')) return;
    setBusy(true);
    setError('');
    setNotice('');
    setConfirmation(undefined);
    try {
      let target = action === 'draft' || action === 'schedule' ? form.target ?? undefined : undefined;
      if (action === 'test') {
        if (!registration) throw new Error('Usa un navegador compatible y abre la PWA instalada en iPhone o iPad.');
        target = await activatePush(registration, subscription);
        setSubscription(await registration.pushManager.getSubscription());
        testId.current ??= crypto.randomUUID();
      }
      const { job } = await invoke<{ job: Job }>({
        action, id: action === 'test' ? testId.current : form.id, title: form.title, body: form.body,
        url: form.url, image: form.image, icon: form.icon, actions: form.actions, subscription_id: target,
        scheduled_at: action === 'schedule' ? new Date(form.date).toISOString() : undefined
      });
      if (action === 'test') {
        testId.current = undefined;
        setNotice(job.accepted ? 'Prueba aceptada por el servicio push de este dispositivo.' : 'Prueba: ' + statuses[job.status] + '.');
      } else {
        setNotice(statuses[job.status] + (job.recipients ? ' · ' + job.accepted + ' aceptados de ' + job.recipients + '.' : '.'));
        if (job.status !== 'draft' && action !== 'schedule') setForm(blank());
      }
      if (page) setPage(0);
      else await load(0);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'No se pudo guardar el aviso.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(job: Job) {
    setConfirmation(undefined);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await invoke({ action: 'delete', id: job.id });
      if (form.id === job.id) setForm(blank());
      setNotice('Aviso eliminado.');
      if (page && dashboard?.history.length === 1) setPage(page - 1);
      else await load(page);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'No se pudo eliminar el aviso.');
    } finally {
      setBusy(false);
    }
  }

  if (!supabase) return <section><h1>Notificaciones</h1><p>Configura Supabase para gestionar avisos.</p></section>;

  if (preparing) return <LoadingState label="Preparando aviso de la noticia" />;

  const stats = dashboard?.stats;
  const image = assetPreview(form.image);
  const icon = assetPreview(form.icon) ?? publicPath('brand/pwa-icon-192.png');

  return (
    <section>
      <h1>Notificaciones</h1>
      {stats ? <dl className="push-stats">
        <div><dt>Suscripciones totales</dt><dd>{stats.total}</dd></div>
        <div><dt>Activas</dt><dd>{stats.active}</dd></div>
        <div><dt>Caducadas</dt><dd>{stats.expired}</dd></div>
        <div><dt>Avisos con envíos aceptados</dt><dd>{stats.sent}</dd></div>
      </dl> : null}
      {sourceError ? <p role="alert">{sourceError}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}

      <div className="push-editor">
        <form ref={editor} className="push-fields" onSubmit={(event) => { event.preventDefault(); void submit('draft'); }}>
          <h2>Redactar aviso</h2>
          <label className="form-field">Título<input required maxLength={maxTitleLength} value={form.title} onChange={(event) => change('title', event.target.value)} /></label>
          <label className="form-field">Mensaje<textarea required maxLength={320} value={form.body} onChange={(event) => change('body', event.target.value)} /></label>
          <label className="form-field">Destino en la PWA<input placeholder="/rutas/es" maxLength={360} value={form.url} onChange={(event) => change('url', event.target.value)} /></label>
          <label className="form-field">Imagen opcional<input placeholder="/media/avisos/imagen.jpg" maxLength={360} value={form.image} onChange={(event) => change('image', event.target.value)} /></label>
          <label className="form-field">Fecha y hora local<input type="datetime-local" value={form.date} onChange={(event) => change('date', event.target.value)} /></label>
          <div className="push-actions">
            <Button type="submit" variant="secondary" disabled={busy}>Guardar borrador</Button>
            <Button type="button" variant="secondary" disabled={busy || !registration} onClick={() => void submit('test')}>Probar en este dispositivo</Button>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => { if (validate(true)) setConfirmation('schedule'); }}>Programar</Button>
            <Button type="button" disabled={busy} onClick={() => { if (validate()) setConfirmation('send'); }}>Enviar a todos</Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => { testId.current = undefined; setForm(blank()); }}>Nuevo aviso</Button>
          </div>
          {pushSupport() === 'install' ? <p>Para hacer una prueba en iPhone o iPad, abre la PWA desde la pantalla de inicio.</p> : null}
          {registration ? <p className="hint">La prueba puede solicitar permiso para recibir avisos en este dispositivo.</p> : null}
        </form>

        <aside className="push-preview" aria-label="Vista previa del aviso">
          <h2>Vista previa</h2>
          <img width="40" height="40" src={icon} alt="Icono de Vive Utrera" />
          <h3>{form.title.trim() || 'Título del aviso'}</h3>
          <p>{form.body.trim() || 'Mensaje del aviso'}</p>
          {image ? <img className="push-preview-image" src={image} alt="Imagen del aviso" /> : null}
          <p className="hint">{form.url || '/preview/'}</p>
        </aside>
      </div>

      <h2>Historial</h2>
      <p className="hint">Los envíos aceptados son los que ha admitido el proveedor push. No indican cuántas personas han visto el aviso.</p>
      <div className="push-history">
        <table className="push-table">
          <thead><tr><th>Aviso</th><th>Destino</th><th>Fecha local</th><th>Estado</th><th>Resultados</th><th>Acciones</th></tr></thead>
          <tbody>{dashboard?.history.map((job) => {
            const pending = job.status === 'draft' || job.status === 'scheduled';
            return <tr key={job.id}>
              <td><strong>{job.title}</strong><br />{job.body}</td>
              <td>{job.url || '/preview/'}</td>
              <td>{displayDate(job.sent_at ?? job.scheduled_at)}</td>
              <td>{statuses[job.status]}{job.target_subscription_id ? ' · Prueba' : ''}</td>
              <td>{job.recipients} destinatarios<br />{job.accepted} aceptados · {job.failed} fallidos<br />{job.expired} caducados · {job.unknown} sin confirmar</td>
              <td><div className="push-actions">
                {pending ? <>
                  <Button type="button" variant="secondary" disabled={busy} onClick={() => edit(job, false)}>Editar</Button>
                  <Button type="button" variant="ghost" disabled={busy} onClick={() => setConfirmation(job)}>Eliminar</Button>
                </> : null}
                <Button type="button" variant="ghost" disabled={busy} onClick={() => edit(job, true)}>Reutilizar</Button>
              </div></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      {dashboard && !dashboard.history.length ? <p>No hay avisos en esta página.</p> : null}
      {dashboard && dashboard.total > 25 ? <div className="push-actions">
        <Button type="button" variant="secondary" disabled={!page || busy} onClick={() => setPage(page - 1)}>Anterior</Button>
        <span>Página {page + 1}</span>
        <Button type="button" variant="secondary" disabled={(page + 1) * 25 >= dashboard.total || busy} onClick={() => setPage(page + 1)}>Siguiente</Button>
      </div> : null}

      <ConfirmDialog isOpen={Boolean(confirmation)}
        title={typeof confirmation === 'object' ? 'Eliminar aviso' : confirmation === 'schedule' && form.target ? 'Confirmar prueba programada' : 'Confirmar envío masivo'}
        message={typeof confirmation === 'object' ? 'Se eliminará el aviso pendiente del historial.'
          : confirmation === 'schedule' ? (form.target ? 'El aviso se enviará al dispositivo de prueba a la hora indicada.' : 'El aviso se enviará a todos los dispositivos activos a la hora indicada.')
            : 'Se enviará el aviso a todos los dispositivos suscritos que estén activos.'}
        confirmLabel={typeof confirmation === 'object' ? 'Eliminar' : confirmation === 'schedule' ? 'Programar' : 'Enviar'}
        onCancel={() => setConfirmation(undefined)}
        onConfirm={() => { if (confirmation) void (typeof confirmation === 'object' ? remove(confirmation) : submit(confirmation)); }}
      />
    </section>
  );
}
