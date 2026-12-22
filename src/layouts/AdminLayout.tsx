import { Bell, BookOpen, ChevronDown, ExternalLink, HeartHandshake, Image, LogOut, Map, Settings, Languages, Landmark, Users, LayoutDashboard } from 'lucide-react';
import { useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { publicPath } from '../lib/routing';
import { useAuth } from '../routes/authContext';

const acogidaAdminUrl = 'https://viveutrera.es/acogida/admin/';
const isAcogidaAdminLinkEnabled = false;

const links = [
  { to: '/admin/configuracion', label: 'Configuracion', icon: Settings },
  { to: '/admin/donativos', label: 'Donativos', icon: HeartHandshake },
  { to: '/admin/tipos', label: 'Tipos', icon: Landmark },
  { to: '/admin/elementos', label: 'Elementos', icon: Landmark },
  { to: '/admin/rutas', label: 'Rutas', icon: Map },
];

const newsLinks = [
  { to: '/admin/blog', label: 'Blog', icon: BookOpen },
  { to: '/admin/notificaciones', label: 'Notificaciones', icon: Bell }
];

const associationLinks = [
  { to: '/admin/colaboradores', label: 'Colaboradores', icon: Users },
  { to: '/admin/colaboradores-pagina', label: 'Textos colaboradores', icon: Users },
  { to: '/admin/anfitriones', label: 'Anfitriones', icon: Users }
];

const advancedLinks = [
  { to: '/admin/panel', label: 'Panel', icon: LayoutDashboard },
  { to: '/admin/idiomas', label: 'Idiomas', icon: Languages },
  { to: '/admin/multimedia', label: 'Multimedia', icon: Image }
];

function renderNavLink({ to, label, icon: Icon }: typeof links[number]) {
  return (
    <NavLink key={to} to={to}>
      <Icon size={18} aria-hidden="true" />
      <span>{label}</span>
    </NavLink>
  );
}

export function AdminLayout() {
  const { signOut, userEmail } = useAuth();
  const location = useLocation();
  const [isSignOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const acogidaDialog = useRef<HTMLDialogElement>(null);
  const isNewsRoute = newsLinks.some(({ to }) => location.pathname === to || location.pathname.startsWith(to + '/'));
  const isAdvancedRoute = advancedLinks.some((link) => location.pathname.startsWith(link.to));

  async function confirmSignOut() {
    setSignOutConfirmOpen(false);
    await signOut();
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <img className="brand-logo" src={publicPath('brand/logo-vive-utrera.png')} alt="Vive Utrera" />
        <div className="admin-sidebar-title" aria-label="Vive Utrera Administracion">
          <strong>VIVE UTRERA</strong>
          <span>ADMINISTRACION</span>
        </div>
        <nav aria-label="Administracion">
          <a href={publicPath('preview')} target="_blank" rel="noreferrer">
            <ExternalLink size={18} />
            <span>Web publica</span>
          </a>
          {links.map(renderNavLink)}
          <details className="admin-nav-group admin-news-group" open={isNewsRoute}>
            <summary><span>Noticias</span><ChevronDown size={16} aria-hidden="true" /></summary>
            {newsLinks.map(renderNavLink)}
          </details>
          {associationLinks.map(renderNavLink)}
          {isAcogidaAdminLinkEnabled ? (
            <a href={acogidaAdminUrl}>
              <HeartHandshake size={18} aria-hidden="true" />
              <span>Admin Ayuda</span>
            </a>
          ) : (
            <button type="button" className="admin-sidebar-button" aria-haspopup="dialog" onClick={() => acogidaDialog.current?.showModal()}>
              <HeartHandshake size={18} aria-hidden="true" />
              <span>Admin Ayuda</span>
            </button>
          )}
          <details className="admin-nav-group" open={isAdvancedRoute}>
            <summary>
              <span>Advanced Setup - Webmaster</span>
              <ChevronDown size={16} />
            </summary>
            {advancedLinks.map(renderNavLink)}
          </details>
        </nav>
      </aside>
      <main className="admin-main">
        <header className="admin-topbar">
          <p>{userEmail ?? 'Administrador'}</p>
          <Button type="button" variant="ghost" icon={<LogOut size={18} />} onClick={() => setSignOutConfirmOpen(true)}>Salir</Button>
        </header>
        <Outlet />
      </main>
      <dialog className="modal native-modal" ref={acogidaDialog} aria-labelledby="acogida-admin-message">
        <h2 id="acogida-admin-message">Tranquilo, paciencia: todo a su debido tiempo</h2>
        <Button type="button" variant="secondary" onClick={() => acogidaDialog.current?.close()}>Cerrar</Button>
      </dialog>
      <ConfirmDialog
        isOpen={isSignOutConfirmOpen}
        title="Cerrar sesion"
        message="Se cerrara la sesion de administracion actual."
        confirmLabel="Salir"
        onCancel={() => setSignOutConfirmOpen(false)}
        onConfirm={confirmSignOut}
      />
    </div>
  );
}
