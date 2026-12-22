import type { BlogPost } from '../../domain/blog';
import { blogExcerpt } from '../../lib/blogContent';
import { mediaUrl } from '../../lib/media';
import { ButtonLink } from '../ui/Button';

export function BlogCard({ post, onLanding = false }: { post: BlogPost; onLanding?: boolean }) {
  return (
    <article className={onLanding ? 'card blog-card blog-card-featured' : 'card blog-card'}>
      {post.image_path ? <img src={mediaUrl(post.image_path)} alt="" loading="lazy" decoding="async" /> : null}
      <div className="blog-card-content">
        {!onLanding && post.featured ? <span className="blog-feature-label">Destacada</span> : null}
        <h2>{post.title}</h2>
        <p>{blogExcerpt(post.content)}</p>
        <ButtonLink to={`/blog/${post.slug}`} aria-label={`Leer «${post.title}»`}>
          {onLanding ? 'Leer noticia' : 'Leer más'}
        </ButtonLink>
      </div>
    </article>
  );
}
