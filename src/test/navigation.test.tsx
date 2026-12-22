import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminLayout } from '../layouts/AdminLayout';
import { GuidePage } from '../pages/public/GuidePage';
import { LandingPage } from '../pages/public/LandingPage';

vi.mock('../routes/authContext', () => ({
  useAuth: () => ({ userEmail: 'admin@example.test', signOut: vi.fn() })
}));
vi.mock('../components/blog/BlogFeaturedCard', () => ({ BlogFeaturedCard: () => null }));
vi.mock('../components/PublicFooter', () => ({ PublicFooter: () => null }));
vi.mock('../components/PublicTopNav', () => ({ PublicTopNav: () => null }));
vi.mock('../components/PushSubscriptionControl', () => ({ PushSubscriptionControl: () => null }));

vi.mock('../data/repositories', async () => {
  const { elementTypes, elements, languages, siteContent } = await import('../data/mockData');
  return {
    guideRepository: {
      getLanguages: async () => languages,
      getCollaborators: async () => [],
      getSiteContent: async (language: keyof typeof siteContent) => siteContent[language],
      getElementTypes: async () => [
        ...elementTypes,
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
    expect(quickLinks.map((link) => link.textContent)).toEqual(['Noticias', 'Ayuda', 'Asociación']);
    expect(quickLinks.map((link) => link.getAttribute('href'))).toEqual(['/blog', 'https://viveutrera.es', 'https://viveutrera.es']);

    fireEvent.click(cards.getByRole('link', { name: /Monumentos/ }));
    expect(await screen.findByRole('heading', { name: 'Monumentos', level: 1 })).toBeVisible();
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
    expect(await screen.findByRole('heading', { name: 'Calles', level: 1 })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Calles y plazas del casco histórico.')).toBeVisible();

    const back = screen.getByRole('link', { name: 'Volver' });
    expect(back).toHaveAttribute('href', '/preview#tipos-de-elementos');
    fireEvent.click(back);
    const guideHeading = await screen.findByRole('heading', { name: 'Guía', level: 2 });
    expect(guideHeading).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
  });

  it('shows the temporary Admin Ayuda message after the Anfitriones menu item', () => {
    render(<MemoryRouter initialEntries={['/admin']}><AdminLayout /></MemoryRouter>);
    const hostLink = screen.getByRole('link', { name: 'Anfitriones' });
    const helpButton = screen.getByRole('button', { name: 'Admin Ayuda' });
    expect(hostLink.nextElementSibling).toBe(helpButton);
    fireEvent.click(helpButton);
    const dialog = screen.getByRole('dialog', { name: 'Tranquilo, paciencia: todo a su debido tiempo' });
    expect(dialog).toBeVisible();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
