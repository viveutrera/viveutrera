import { describe, expect, it } from 'vitest';
import { blogExcerpt, blogPlainText, blogSlug, normalizeBlogLink, sanitizeBlogContent } from './blogContent';

describe('blog formatting', () => {
  it('keeps paragraphs and allowed formatting while discarding unsupported structure and attributes', () => {
    const source = '<p id="a"><strong>Feria</strong><br><em>de Utrera</em> <a href="https://viveutrera.es/preview" target="_blank">Visita</a></p><iframe title="Mapa"></iframe>';
    expect(sanitizeBlogContent(source)).toBe('<p><strong>Feria</strong><br><em>de Utrera</em> <a href="https://viveutrera.es/preview">Visita</a></p>');
  });

  it('restricts links to complete HTTP and HTTPS addresses', () => {
    expect(normalizeBlogLink('ftp://example.com/')).toBeNull();
    expect(normalizeBlogLink('/preview')).toBeNull();
    expect(sanitizeBlogContent('<p><a href="/blog">Leer</a></p>')).toBe('<p>Leer</p>');
    expect(normalizeBlogLink(' https://viveutrera.es ')).toBe('https://viveutrera.es/');
  });

  it('uses plain text between blocks and clips excerpts between words', () => {
    expect(blogPlainText('<p>Fiesta &amp; feria</p><p>de<br>Utrera</p>')).toBe('Fiesta & feria de Utrera');
    expect(blogExcerpt('<p>Noticias y actividades de Utrera</p>', 17)).toBe('Noticias y…');
  });

  it('normalizes titles to stable slug bases', () => {
    expect(blogSlug(' ¡Día   de la Música — Utrera! ')).toBe('dia-de-la-musica-utrera');
    expect(blogSlug('🎵')).toBe('entrada');
  });
});
