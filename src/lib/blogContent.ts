import DOMPurify from 'dompurify';

export function normalizeBlogLink(value: string) {
  try {
    const url = new URL(value.trim());
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function cleanFragment(html: string) {
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'a'],
    ALLOWED_ATTR: ['href'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOWED_URI_REGEXP: /^https?:\/\//i,
    RETURN_DOM_FRAGMENT: true
  }) ?? document.createDocumentFragment();

  for (const element of clean.querySelectorAll('[href]')) {
    if (element.localName !== 'a') element.removeAttribute('href');
  }
  for (const link of clean.querySelectorAll('a')) {
    const href = normalizeBlogLink(link.getAttribute('href') ?? '');
    if (href) link.setAttribute('href', href);
    else link.replaceWith(...link.childNodes);
  }
  return clean;
}

export function sanitizeBlogContent(html: string) {
  const template = document.createElement('template');
  template.content.append(cleanFragment(html));
  return template.innerHTML;
}

export function blogPlainText(html: string) {
  const fragment = cleanFragment(html);
  for (const separator of fragment.querySelectorAll('p, br')) separator.after(' ');
  return (fragment.textContent ?? '').replace(/\s+/gu, ' ').trim();
}

export function blogExcerpt(html: string, limit = 180) {
  const text = blogPlainText(html);
  if (text.length <= limit) return text;
  const boundary = text.lastIndexOf(' ', limit);
  return boundary > 0 ? text.slice(0, boundary) + '…' : '…';
}

export function blogSlug(title: string) {
  return title.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-/, '').slice(0, 100).replace(/-$/, '') || 'entrada';
}

export function blogDate(value: string) {
  return new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeZone: 'Europe/Madrid' }).format(new Date(value));
}
