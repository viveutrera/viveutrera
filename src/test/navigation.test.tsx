import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mediaUrl } from '../lib/media';
import { PublicTopNav } from '../components/PublicTopNav';
import { AdminLayout } from '../layouts/AdminLayout';
import { AboutPage } from '../pages/public/AboutPage';
import { GuidePage } from '../pages/public/GuidePage';
import { LandingPage } from '../pages/public/LandingPage';
import { MemberLogin } from '../pages/public/MemberLogin';

vi.mock('../routes/authContext', () => ({
  useAuth: () => ({ userEmail: 'admin@example.test', signOut: vi.fn() })
}));
vi.mock('../components/blog/BlogFeaturedCard', () => ({ BlogFeaturedCard: () => null }));
vi.mock('../components/HostingIndicator', () => ({ HostingIndicator: ({ children }: { children?: ReactNode }) => children ?? null }));
vi.mock('../components/PwaInstallButton', () => ({ PwaInstallButton: () => null }));
vi.mock('../components/PushSubscriptionControl', () => ({ PushSubscriptionControl: () => null }));

vi.mock('../data/repositories', async () => {
  const { elementTypes, elements, languages, siteContent } = await import('../data/mockData');
  return {
    guideRepository: {
      getLanguages: async () => languages,
      getCollaborators: async () => [],
      getContactContent: async () => ({}),
      getSiteContent: async (language: keyof typeof siteContent) => ({ ...siteContent[language], cityImageObjectKey: 'type-covers/city.webp' }),
      getElementTypes: async () => [
        ...elementTypes.map((type) => type.id === 'type-monument'
          ? { ...type, coverImageObjectKey: 'type-covers/monuments.webp' }
          : type),
        { ...elementTypes[2], id: 'parks', sortOrder: 4, name: { es: 'Parques' } },
        { ...elementTypes[2], id: 'markets', sortOrder: 5, name: { es: 'Mercados' } },
        { ...elementTypes[2], id: 'people', sortOrder: 6, name: { es: 'Personajes' } },
        { ...elementTypes[2], id: 'events', sortOrder: 7, name: { es: 'Eventos' } }
      ],
      getElementPage: async (language: keyof typeof siteContent, { typeId, limit }: { typeId: string; limit: number }) => ({
        items: elements.filter((element) => !typeId || element.typeId === typeId).slice(0, limit),
        hasMore: false,
        contentLanguage: language
      })
    }
  };
});

beforeEach(() => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value() { this.setAttribute('open', ''); } },
    close: { configurable: true, value() { this.removeAttribute('open'); } }
  });
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Vive Utrera navigation', () => {
  it('opens the guide from the ordered landing cards and switches type through the modal', async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
    sessionStorage.setItem('viveutrera:guide-catalog-state', JSON.stringify({
      language: 'es',
      contentLanguage: 'es',
      typeId: 'type-monument',
      query: 'búsqueda anterior',
      elements: [],
      hasMore: false,
      scrollY: 0
    }));
    render(
      <MemoryRouter initialEntries={['/preview']}>
        <Routes>
          <Route path="/preview" element={<LandingPage />} />
          <Route path="/guia/:idioma?" element={<GuidePage />} />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByRole('heading', { name: 'Una ciudad para escuchar con calma' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Guía', level: 2 })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Tours' })).not.toBeInTheDocument();
    const cards = within(await screen.findByRole('navigation', { name: 'Tipos de elementos' }));
    expect(cards.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/guia/es?tipo=type-monument', '/guia/es?tipo=type-street', '/guia/es?tipo=type-culture',
      '/guia/es?tipo=parks', '/guia/es?tipo=markets', '/guia/es?tipo=people'
    ]);
    const quickLinks = within(screen.getByRole('navigation', { name: 'Accesos rápidos' })).getAllByRole('link');
    expect(quickLinks.map((link) => link.textContent)).toEqual(['Noticias', 'VU-Acoge', 'Asociación']);
    expect(quickLinks.map((link) => link.getAttribute('href'))).toEqual(['/blog', 'https://viveutrera.es/acogida/', '/quienes-somos']);
    const community = within(screen.getByRole('navigation', { name: 'Donativos, colaboradores y anfitriones' }));
    expect(community.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/donativos', '/colaboradores', '/host/login']);
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/admin']);

    fireEvent.click(cards.getByRole('link', { name: /Monumentos/ }));
    const monuments = await screen.findByRole('heading', { name: 'Monumentos', level: 1 });
    expect(monuments).toBeVisible();
    expect(monuments.closest('header')?.querySelector('img')).toHaveAttribute('src', mediaUrl('type-covers/monuments.webp'));
    expect(screen.getByRole('textbox', { name: 'Buscar lugares' })).toHaveValue('');
    expect(await screen.findByRole('heading', { name: 'Parroquia de Santiago' })).toBeVisible();

    const filter = screen.getByRole('button', { name: 'Tipos de elementos' });
    const searchRow = screen.getByRole('textbox', { name: 'Buscar lugares' }).parentElement?.parentElement;
    expect(searchRow).toContainElement(filter);
    fireEvent.click(filter);
    const dialog = within(screen.getByRole('dialog', { name: 'Tipos de elementos' }));
    const selected = dialog.getByRole('button', { name: 'Monumentos' });
    expect(selected).toHaveAttribute('aria-pressed', 'true');
    expect(selected).toHaveFocus();
    fireEvent.click(dialog.getByRole('button', { name: 'Calles' }));
    const streets = await screen.findByRole('heading', { name: 'Calles', level: 1 });
    expect(streets).toBeVisible();
    expect(streets.closest('header')?.querySelector('img')).toHaveAttribute('src', mediaUrl('type-covers/city.webp'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Calles y plazas del casco histórico.')).toBeVisible();

    const back = screen.getByRole('link', { name: 'Volver' });
    expect(back).toHaveAttribute('href', '/preview#tipos-de-elementos');
    fireEvent.click(back);
    const guideHeading = await screen.findByRole('heading', { name: 'Guía', level: 2 });
    expect(guideHeading).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  });

  it('moves the guide highlights to the association page linked from the landing', async () => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    render(<MemoryRouter initialEntries={['/preview']}><Routes>
      <Route path="/preview" element={<LandingPage />} />
      <Route path="/quienes-somos" element={<AboutPage />} />
    </Routes></MemoryRouter>);

    const quickLinks = within(await screen.findByRole('navigation', { name: 'Accesos rápidos' }));
    expect(screen.queryByRole('heading', { name: 'Audioguías' })).not.toBeInTheDocument();
    fireEvent.click(quickLinks.getByRole('link', { name: 'Asociación' }));
    expect(await screen.findByRole('heading', { name: 'Quiénes somos', level: 1 })).toBeVisible();
    for (const title of ['Audioguías', 'Historia', 'Fiestas y tradiciones']) {
      expect(screen.getByRole('heading', { name: title, level: 3 })).toBeVisible();
    }
    expect(screen.getByRole('link', { name: 'Explorar la guía' })).toHaveAttribute('href', '/preview#tipos-de-elementos');
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it('opens the public menus and reaches the inactive Socios login', () => {
    render(
      <MemoryRouter initialEntries={['/preview']}>
        <Routes>
          <Route path="/preview" element={<PublicTopNav current="es" languages={[]} />} />
          <Route path="/socios" element={<MemberLogin />} />
        </Routes>
      </MemoryRouter>
    );
    const menu = within(screen.getByRole('navigation', { name: 'Menu principal' }));
    fireEvent.click(menu.getByRole('button', { name: 'Guía' }));
    expect(menu.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Inicio', '/preview#tipos-de-elementos'], ['Noticias', '/blog'], ['Tours', '/tours/es'], ['Rutas', '/rutas/es'], ['Anfitriones', '/host/login'],
      ['VU-Acoge', 'https://viveutrera.es/acogida/']
    ]);
    fireEvent.click(menu.getByRole('button', { name: 'Asociación' }));
    expect(menu.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Quiénes somos', '/quienes-somos'], ['Socios', '/socios'], ['Donativos', '/donativos'], ['Colaboradores', '/colaboradores']
    ]);
    fireEvent.click(menu.getByRole('link', { name: 'Socios' }));
    expect(screen.getByRole('region', { name: 'Acceso a Socios' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Correo' })).toBeDisabled();
    expect(screen.getByLabelText('Contraseña')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Entrar como socio' })).toBeDisabled();
  });

  it('places Blog and Notificaciones together under the open Noticias menu', () => {
    render(<MemoryRouter initialEntries={['/admin/notificaciones']}><AdminLayout /></MemoryRouter>);
    const news = screen.getByText('Noticias').closest('details');
    expect(news).toHaveAttribute('open');
    expect(within(news!).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/admin/blog', '/admin/notificaciones']);
    expect(screen.getByRole('link', { name: 'Notificaciones' })).toHaveAttribute('aria-current', 'page');
  });

  it('links directly to Acoge administration after Anfitriones', () => {
    render(<MemoryRouter initialEntries={['/admin']}><AdminLayout /></MemoryRouter>);
    const hostLink = screen.getByRole('link', { name: 'Anfitriones' });
    const adminLink = screen.getByRole('link', { name: 'VU-Acoge' });
    expect(hostLink.nextElementSibling).toBe(adminLink);
    expect(adminLink).toHaveAttribute('href', 'https://viveutrera.es/acogida/admin/');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
