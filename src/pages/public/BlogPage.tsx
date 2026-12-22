import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { BlogCard } from '../../components/blog/BlogCard';
import { PublicFooter } from '../../components/PublicFooter';
import { PublicTopNav } from '../../components/PublicTopNav';
import { Button, ButtonLink } from '../../components/ui/Button';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { blogError, blogRepository } from '../../data/blogRepository';
import { guideRepository } from '../../data/repositories';
import type { BlogPost } from '../../domain/blog';
import type { Language, LanguageCode } from '../../domain/types';
import { blogDate, blogExcerpt, sanitizeBlogContent } from '../../lib/blogContent';
import { defaultLanguageCode, getPersistedLanguage } from '../../lib/language';
import { mediaUrl } from '../../lib/media';
import { setSeo } from '../../lib/seo';

function BlogLayout({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<LanguageCode>(getPersistedLanguage() ?? defaultLanguageCode);
  const [languages, setLanguages] = useState<Language[]>([]);

  useEffect(() => {
    let active = true;
    guideRepository.getLanguages().then((result) => { if (active) setLanguages(result); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  return (
    <>
      <PublicTopNav current={language} languages={languages} onLanguageSelect={setLanguage} />
      <main className="section blog-page" lang="es">{children}</main>
      <PublicFooter />
    </>
  );
}

export function BlogPage() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [nextOffset, setNextOffset] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const pending = useRef(true);

  useEffect(() => {
    window.scrollTo(0, 0);
    setSeo({ title: 'Noticias | Vive Utrera', description: 'Noticias y actividades de Vive Utrera.', path: '/blog', language: 'es' });
  }, []);

  useEffect(() => {
    let active = true;
    blogRepository.page(offset).then((page) => {
      if (!active) return;
      setPosts((current) => [...current, ...page.posts.filter((post) => !current.some((previous) => previous.id === post.id))]);
      setHasMore(page.hasMore);
      setNextOffset(offset + page.posts.length);
    }).catch((failure) => {
      if (active) setError(blogError(failure, 'No se pudieron cargar las publicaciones.'));
    }).finally(() => {
      if (active) {
        pending.current = false;
        setBusy(false);
      }
    });
    return () => { active = false; };
  }, [offset, attempt]);

  function loadMore() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    if (error) setAttempt((value) => value + 1);
    else setOffset(nextOffset);
  }

  return (
    <BlogLayout>
      <h1>Noticias</h1>
      {busy && !posts.length ? <LoadingState label="Cargando publicaciones" /> : null}
      {error ? <ErrorState message={error} /> : null}
      {!busy && !error && !posts.length ? <EmptyState title="Aún no hay publicaciones" message="Aquí aparecerán las noticias y actividades de Vive Utrera." /> : null}
      {posts.length ? (
        <section className="blog-grid" aria-label="Publicaciones">
          {posts.map((post) => <BlogCard key={post.id} post={post} />)}
        </section>
      ) : null}
      {error || hasMore ? (
        <Button type="button" className="blog-more" variant="secondary" disabled={busy} onClick={loadMore}>
          {busy ? 'Cargando…' : error ? 'Reintentar' : 'Cargar más'}
        </Button>
      ) : null}
    </BlogLayout>
  );
}

export function BlogPostPage() {
  const { slug = '' } = useParams();
  return <BlogArticle key={slug} slug={slug} />;
}

function BlogArticle({ slug }: { slug: string }) {
  const [post, setPost] = useState<BlogPost | null>();
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    window.scrollTo(0, 0);
    setSeo({ title: 'Noticias | Vive Utrera', description: 'Noticias y actividades de Vive Utrera.', path: '/blog/' + slug, language: 'es' });
    blogRepository.bySlug(slug).then((result) => {
      if (!active) return;
      setPost(result);
      if (result) setSeo({
        title: result.title + ' | Vive Utrera',
        description: blogExcerpt(result.content),
        path: '/blog/' + result.slug,
        language: 'es',
        type: 'article'
      });
    }).catch((failure) => {
      if (active) setError(blogError(failure, 'No se pudo cargar la publicación.'));
    });
    return () => { active = false; };
  }, [slug]);

  return (
    <BlogLayout>
      <ButtonLink to="/blog" variant="secondary">Volver a noticias</ButtonLink>
      {error ? <ErrorState message={error} /> : post === undefined ? (
        <LoadingState label="Cargando publicación" />
      ) : !post ? (
        <EmptyState title="Publicación no encontrada" message="La entrada solicitada no está disponible." />
      ) : (
        <article className="blog-article">
          <h1>{post.title}</h1>
          {post.published_at ? <time dateTime={post.published_at}>{blogDate(post.published_at)}</time> : null}
          {post.image_path ? <img src={mediaUrl(post.image_path)} alt="" decoding="async" /> : null}
          <div className="blog-prose" dangerouslySetInnerHTML={{ __html: sanitizeBlogContent(post.content) }} />
        </article>
      )}
    </BlogLayout>
  );
}
