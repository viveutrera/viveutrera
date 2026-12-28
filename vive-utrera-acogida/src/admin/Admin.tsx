import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { adminClient, deleteCatalogEntry, errorMessage, readCatalog, saveEntry } from './api';
import { removeCatalogRow, sections, upsertCatalogRow, type Catalog, type CatalogSection } from './catalog';
import { CatalogEditor } from './CatalogEditor';
import { AuditHistory } from './AuditHistory';
import { Overview } from './Overview';
import { sendPhoto } from './photo';

type Client = NonNullable<typeof adminClient>;

export function Admin() {
  return (
    <>
      <header className="site-header">
        <div className="container header-content">
          <a className="wordmark public-wordmark" href={import.meta.env.BASE_URL}>
            <span>Vive Utrera <strong>Acoge</strong></span>
            <Plus className="brand-cross" size={17} strokeWidth={3.5} aria-hidden="true" />
          </a>
          <a href={import.meta.env.BASE_URL}>Volver a la guía</a>
        </div>
      </header>
      <main className="container admin-main">
        <h1>Administración</h1>
        {adminClient ? <SessionPanel client={adminClient} /> : (
          <p>Configura Supabase para acceder al panel de administración.</p>
        )}
      </main>
    </>
  );
}

function SessionPanel({ client }: { client: Client }) {
  const [session, setSession] = useState<Session | null>();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const { data } = client.auth.onAuthStateChange((_, current) => setSession(current));
    return () => data.subscription.unsubscribe();
  }, [client]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setStatus('');
    try {
      const { error } = await client.auth.signInWithPassword({
        email: String(form.get('email') ?? '').trim(),
        password: String(form.get('password') ?? ''),
      });
      if (error) {
        setStatus(error.status === 429 ? 'Espera unos minutos antes de volver a intentarlo.'
          : 'No se pudo iniciar sesión. Comprueba los datos de acceso y vuelve a intentarlo.');
      }
    } catch (error) {
      setStatus(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setStatus('');
    try {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch (error) {
      setStatus(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (session === undefined) return <p role="status">Comprobando la sesión…</p>;

  if (!session) {
    return (
      <form className="admin-form admin-login" onSubmit={signIn}>
        <h2>Iniciar sesión</h2>
        <label className="admin-field">Correo electrónico
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label className="admin-field">Contraseña
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <button type="submit" className="button admin-primary" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
        {status && <p role="alert">{status}</p>}
      </form>
    );
  }

  return (
    <>
      <div className="admin-session">
        <span>{session.user.email}</span>
        <button type="button" className="button" onClick={signOut} disabled={busy}>Cerrar sesión</button>
      </div>
      {status && <p role="alert">{status}</p>}
      <AdminAccess key={session.user.id} client={client} userId={session.user.id} />
    </>
  );
}

function AdminAccess({ client, userId }: { client: Client; userId: string }) {
  const [role, setRole] = useState<string | null>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      const result = await client.from('acogida_admins').select('role').eq('user_id', userId)
        .abortSignal(controller.signal).maybeSingle();
      if (controller.signal.aborted) return;
      if (result.error) setError(errorMessage(result.error));
      else setRole(result.data?.role ?? null);
    }
    void check().catch((reason) => {
      if (!controller.signal.aborted) setError(errorMessage(reason));
    });
    return () => controller.abort();
  }, [client, userId, attempt]);

  if (error) return (
    <div className="admin-feedback">
      <p role="alert">No se pudo comprobar el acceso. {error}</p>
      <button type="button" className="button" onClick={() => {
        setError('');
        setAttempt((value) => value + 1);
      }}>Volver a intentar</button>
    </div>
  );
  if (role === undefined) return <p role="status">Comprobando los permisos…</p>;
  if (role !== 'admin' && role !== 'superadmin') {
    return <p role="alert">Esta cuenta no tiene acceso a la administración de Acogida.</p>;
  }
  return <Dashboard client={client} />;
}

function Dashboard({ client }: { client: Client }) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [current, setCurrent] = useState<CatalogSection | 'audit' | 'overview'>('overview');
  const [openLocation, setOpenLocation] = useState<string>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const menu = sections.filter(({ key }) => key !== 'location_translations' && key !== 'category_translations');
  const section = menu.find((item) => item.key === current);

  useEffect(() => {
    const controller = new AbortController();
    readCatalog(client, controller.signal).then(setCatalog).catch((reason) => {
      if (!controller.signal.aborted) setError(errorMessage(reason));
    });
    return () => controller.abort();
  }, [client, attempt]);

  return (
    <>
      <nav className="admin-nav" aria-label="Secciones de administración">
        <button className="button" type="button" aria-pressed={current === 'overview'}
          onClick={() => setCurrent('overview')}>Panel principal</button>
        {menu.map(({ key, title }) => (
          <button key={key} className="button" type="button" aria-pressed={current === key}
            onClick={() => { setOpenLocation(undefined); setCurrent(key); }}>{title}</button>
        ))}
        <button className="button" type="button" aria-pressed={current === 'audit'}
          onClick={() => setCurrent('audit')}>Historial</button>
      </nav>
      {current === 'audit' ? <AuditHistory client={client} /> : catalog && current === 'overview' ? (
        <Overview client={client} catalog={catalog} onOpenLocation={(id) => {
          setOpenLocation(id);
          setCurrent('locations');
        }} />
      ) : catalog && section ? (
        <CatalogEditor key={current} initialId={current === 'locations' ? openLocation : undefined} catalog={catalog} section={section} client={client}
          saveTranslation={async (key, row, values) => {
            const translation = sections.find((entry) => entry.key === key)!;
            const saved = await saveEntry(client, translation, row, values);
            setCatalog((previous) => previous && upsertCatalogRow(previous, key, saved));
            return saved;
          }}
          removeRecord={async (key, id) => {
            const cleaned = await deleteCatalogEntry(client, key, id);
            setCatalog((previous) => previous && removeCatalogRow(previous, key, id));
            return cleaned;
          }} changePhoto={async (row, image) => {
          const { data, error } = await client.auth.getSession();
          if (error || !data.session) throw new Error('Vuelve a iniciar sesión para modificar fotografías.');
          const previousPath = typeof row.image_path === 'string' ? row.image_path : null;
          const result = await sendPhoto(data.session.access_token, row.id, previousPath, image);
          setCatalog((previous) => {
            const latest = previous?.locations.find((entry) => entry.id === row.id);
            return previous && latest
              ? upsertCatalogRow(previous, 'locations', { ...latest, image_path: result.imagePath })
              : previous;
          });
          return result;
        }} save={async (row, values) => {
          const saved = await saveEntry(client, section, row, values);
          setCatalog((previous) => {
            if (!previous) return previous;
            const latest = section.key === 'locations' && row
              ? previous.locations.find((entry) => entry.id === row.id) : undefined;
            const imageChanged = latest && latest.image_path !== row?.image_path;
            return upsertCatalogRow(previous, section.key, imageChanged ? { ...saved, image_path: latest.image_path } : saved);
          });
          return saved;
        }} />
      ) : error ? (
        <div className="admin-feedback">
          <p role="alert">No se pudo cargar el catálogo. {error}</p>
          <button type="button" className="button" onClick={() => {
            setError('');
            setAttempt((value) => value + 1);
          }}>Volver a intentar</button>
        </div>
      ) : <p role="status">Cargando el catálogo…</p>}
    </>
  );
}
