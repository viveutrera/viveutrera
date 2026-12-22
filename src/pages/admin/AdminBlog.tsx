import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button, ButtonLink } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { FormField, SelectField } from '../../components/ui/FormField';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { blogError, blogRepository } from '../../data/blogRepository';
import type { BlogPostSummary } from '../../domain/blog';
import { blogDate } from '../../lib/blogContent';
import { blogNotificationPath } from '../../lib/routing';

export function AdminBlog() {
  const location = useLocation();
  const [posts, setPosts] = useState<BlogPostSummary[]>();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [featured, setFeatured] = useState('all');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [deleting, setDeleting] = useState<BlogPostSummary>();
  const [notice, setNotice] = useState<string>(location.state?.notice ?? '');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    blogRepository.list().then((rows) => { if (active) setPosts(rows); }).catch((failure) => {
      if (active) setError(blogError(failure, 'No se pudo cargar el listado del blog.'));
    });
    return () => { active = false; };
  }, []);

  const search = query.trim().toLocaleLowerCase('es');
  const visible = posts?.filter((post) =>
    (status === 'all' || post.status === status) &&
    (featured === 'all' || post.featured === (featured === 'yes')) &&
    post.title.toLocaleLowerCase('es').includes(search)
  );

  async function changePost(id: string, noticeText: string, operation: () => Promise<BlogPostSummary | undefined>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    setDeleting(undefined);
    try {
      const updated = await operation();
      setPosts((rows) => updated ? rows?.map((row) => row.id === id ? updated : row) : rows?.filter((row) => row.id !== id));
      setNotice(noticeText);
    } catch (failure) {
      setError(blogError(failure, 'No se pudo completar la operación. Inténtalo de nuevo.'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="admin-section">
      <div className="admin-title-row">
        <h1>Blog</h1>
        <ButtonLink to="/admin/blog/nueva">Nueva entrada</ButtonLink>
      </div>
      <div className="admin-tools blog-admin-filters">
        <FormField name="blog-query" type="search" label="Buscar por título" value={query} onChange={(event) => setQuery(event.target.value)} />
        <SelectField id="blog-status" label="Estado" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="all">Todas</option>
          <option value="published">Publicadas</option>
          <option value="draft">Borradores</option>
        </SelectField>
        <SelectField id="blog-featured" label="Destacada" value={featured} onChange={(event) => setFeatured(event.target.value)}>
          <option value="all">Todas</option>
          <option value="yes">Sí</option>
          <option value="no">No</option>
        </SelectField>
      </div>
      {notice ? <p role="status" className="state state-success">{notice}</p> : null}
      {error ? <ErrorState message={error} /> : null}
      {!posts && !error ? <LoadingState label="Cargando entradas" /> : null}
      {visible?.length === 0 ? <EmptyState title="Sin entradas" message={posts?.length ? 'Prueba con otros filtros.' : 'Crea la primera entrada del blog.'} /> : null}
      {visible?.length ? (
        <ul className="blog-admin-posts">
          {visible.map((post) => {
            const published = post.status === 'published';
            const date = published && post.published_at ? post.published_at : post.created_at;
            return (
              <li className="card blog-admin-post" key={post.id}>
                <div>
                  <h2>{post.title}</h2>
                  <p>{published ? 'Publicada' : 'Borrador'} · {post.featured ? 'Destacada · ' : ''}<time dateTime={date}>{blogDate(date)}</time></p>
                </div>
                <div className="blog-editor-tools">
                  <ButtonLink to={`/admin/blog/${post.id}`} variant="secondary">Editar</ButtonLink>
                  {published ? <ButtonLink to={blogNotificationPath(post.slug)} variant="ghost">Preparar aviso</ButtonLink> : null}
                  <Button type="button" variant="ghost" disabled={busy} onClick={() => void changePost(post.id,
                    published ? 'Entrada pasada a borrador.' : 'Entrada publicada.',
                    () => blogRepository.updateFlags(post.id, { status: published ? 'draft' : 'published' })
                  )}>{published ? 'Pasar a borrador' : 'Publicar'}</Button>
                  <Button type="button" variant="ghost" disabled={busy} onClick={() => void changePost(post.id,
                    post.featured ? 'Entrada desmarcada como destacada.' : 'Entrada marcada como destacada.',
                    () => blogRepository.updateFlags(post.id, { featured: !post.featured })
                  )}>{post.featured ? 'Quitar destacado' : 'Destacar'}</Button>
                  <Button type="button" variant="danger" disabled={busy} onClick={() => setDeleting(post)}>Eliminar</Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      <ConfirmDialog isOpen={Boolean(deleting)} title="Eliminar entrada"
        message={deleting ? `¿Quieres eliminar «${deleting.title}»? Esta acción es permanente.` : ''}
        confirmLabel="Eliminar" onCancel={() => setDeleting(undefined)} onConfirm={() => {
          if (deleting) void changePost(deleting.id, 'Entrada eliminada.', async () => {
            await blogRepository.remove(deleting.id);
            return undefined;
          });
        }} />
    </section>
  );
}
