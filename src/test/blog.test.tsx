import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlogFeaturedCard } from '../components/blog/BlogFeaturedCard';
import { blogRepository } from '../data/blogRepository';
import type { BlogPost } from '../domain/blog';
import { AdminBlog } from '../pages/admin/AdminBlog';
import { AdminNotifications } from '../pages/admin/AdminNotifications';
import { BlogPage, BlogPostPage } from '../pages/public/BlogPage';
import { Route, Routes } from 'react-router-dom';

const invokePush = vi.hoisted(() => vi.fn());

vi.mock('../lib/supabase', () => ({ supabase: { functions: { invoke: invokePush } } }));
vi.mock('../lib/webPush', () => ({ pushSupport: () => 'unavailable' }));

vi.mock('../data/blogRepository', async (importOriginal) => ({
  ...await importOriginal<typeof import('../data/blogRepository')>(),
  blogRepository: { featured: vi.fn(), page: vi.fn(), bySlug: vi.fn(), list: vi.fn() }
}));
vi.mock('../components/PublicFooter', () => ({ PublicFooter: () => null }));
vi.mock('../components/PublicTopNav', () => ({ PublicTopNav: () => null }));
vi.mock('../data/repositories', () => ({ guideRepository: { getLanguages: async () => [] } }));

const published: BlogPost = {
  id: 'publica', slug: 'feria-de-utrera', title: 'Feria de Utrera', status: 'published', featured: true,
  content: '<p><strong>Paseo</strong> por <em>Utrera</em> <a href="https://viveutrera.es/preview">Ver guía</a>.</p>',
  image_path: null, created_at: '2026-12-17T10:00:00Z', updated_at: '2026-12-18T10:00:00Z', published_at: '2026-12-18T10:00:00Z'
};
const draft: BlogPost = { ...published, id: 'privada', slug: 'concierto', title: 'Concierto', status: 'draft', featured: false, published_at: null };

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  invokePush.mockResolvedValue({
    data: { stats: { total: 0, active: 0, expired: 0, sent: 0 }, history: [], total: 0 }, error: null
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('blog views', () => {
  it('links the featured publication and hides the card if the query returns none', async () => {
    vi.mocked(blogRepository.featured).mockResolvedValueOnce(published).mockResolvedValueOnce(null);
    const first = render(<MemoryRouter><BlogFeaturedCard /></MemoryRouter>);
    expect(await screen.findByRole('link', { name: 'Leer «Feria de Utrera»' })).toHaveAttribute('href', '/blog/feria-de-utrera');
    expect(screen.getByText('Paseo por Utrera Ver guía.')).toBeVisible();
    first.unmount();
    const empty = render(<MemoryRouter><BlogFeaturedCard /></MemoryRouter>);
    await vi.waitFor(() => expect(blogRepository.featured).toHaveBeenCalledTimes(2));
    expect(empty.container).toBeEmptyDOMElement();
  });

  it('opens the public detail with rich formatting and treats absent or draft slugs alike', async () => {
    vi.mocked(blogRepository.page).mockResolvedValue({ posts: [published], hasMore: false });
    vi.mocked(blogRepository.bySlug).mockImplementation(async (slug) => slug === published.slug ? published : null);
    const first = render(
      <MemoryRouter initialEntries={['/blog']}>
        <Routes>
          <Route path="/blog" element={<BlogPage />} />
          <Route path="/blog/:slug" element={<BlogPostPage />} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.click(await screen.findByRole('link', { name: 'Leer «Feria de Utrera»' }));
    expect(await screen.findByRole('heading', { name: published.title, level: 1 })).toBeVisible();
    expect(screen.getByText('Paseo', { selector: 'strong' })).toBeVisible();
    expect(screen.getByText('Utrera', { selector: 'em' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ver guía' })).toHaveAttribute('href', 'https://viveutrera.es/preview');
    first.unmount();
    render(<MemoryRouter initialEntries={['/blog/concierto']}><Routes>
      <Route path="/blog/:slug" element={<BlogPostPage />} />
    </Routes></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Publicación no encontrada' })).toBeVisible();
    expect(screen.queryByText(draft.title)).not.toBeInTheDocument();
  });

  it('prepares an editable notification from a published entry without sending or saving it', async () => {
    vi.mocked(blogRepository.list).mockResolvedValue([published, draft]);
    vi.mocked(blogRepository.bySlug).mockResolvedValue(published);
    render(<MemoryRouter initialEntries={['/admin/blog']}><Routes>
      <Route path="/admin/blog" element={<AdminBlog />} />
      <Route path="/admin/notificaciones" element={<AdminNotifications />} />
    </Routes></MemoryRouter>);

    const list = within(await screen.findByRole('list'));
    expect(list.getAllByRole('link', { name: 'Preparar aviso' })).toHaveLength(1);
    fireEvent.click(list.getByRole('link', { name: 'Preparar aviso' }));
    expect(await screen.findByLabelText('Título')).toHaveValue('Feria de Utrera');
    expect(screen.getByLabelText('Mensaje')).toHaveValue('Paseo por Utrera Ver guía.');
    expect(screen.getByLabelText('Destino en la PWA')).toHaveValue('/blog/feria-de-utrera');
    expect(screen.getByLabelText('Fecha y hora local')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('Mensaje'), { target: { value: 'Noticia de la feria' } });
    expect(screen.getByLabelText('Mensaje')).toHaveValue('Noticia de la feria');
    expect(blogRepository.bySlug).toHaveBeenCalledWith(published.slug);
    expect(invokePush).toHaveBeenCalledExactlyOnceWith('send-push-notification', { body: { action: 'list', page: 0 } });
  });

  it('leaves the notification blank when the article is no longer published', async () => {
    vi.mocked(blogRepository.bySlug).mockResolvedValue(null);
    render(<MemoryRouter initialEntries={['/admin/notificaciones?noticia=concierto']}><AdminNotifications /></MemoryRouter>);
    expect(await screen.findByText('La noticia ya no está publicada o no existe.')).toBeVisible();
    expect(screen.getByLabelText('Título')).toHaveValue('');
    expect(screen.getByLabelText('Destino en la PWA')).toHaveValue('');
    expect(invokePush).toHaveBeenCalledExactlyOnceWith('send-push-notification', { body: { action: 'list', page: 0 } });
  });

  it('filters administration by both featured values, state and title', async () => {
    vi.mocked(blogRepository.list).mockResolvedValue([published, draft]);
    render(<MemoryRouter><AdminBlog /></MemoryRouter>);
    const list = within(await screen.findByRole('list'));
    expect(list.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Destacada'), { target: { value: 'no' } });
    expect(list.getByRole('heading', { name: draft.title })).toBeVisible();
    expect(list.queryByRole('heading', { name: published.title })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Destacada'), { target: { value: 'yes' } });
    expect(list.getByRole('heading', { name: published.title })).toBeVisible();
    fireEvent.change(screen.getByLabelText('Destacada'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'draft' } });
    expect(list.getByRole('heading', { name: draft.title })).toBeVisible();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar por título' }), { target: { value: 'Feria' } });
    expect(screen.getByRole('heading', { name: 'Sin entradas' })).toBeVisible();
  });
});
