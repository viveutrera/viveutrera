const repositoryBase = '/viveutrera';

export const guideCategoriesAnchor = 'tipos-de-elementos';
export const guideStartPath = '/preview#' + guideCategoriesAnchor;
export const associationAboutPath = '/quienes-somos';
export const acogidaUrl = 'https://viveutrera.es/acogida/';

export function blogNotificationPath(slug: string) {
  return '/admin/notificaciones?' + new URLSearchParams({ noticia: slug });
}

export function routerBasename() {
  return window.location.pathname === repositoryBase || window.location.pathname.startsWith(`${repositoryBase}/`)
    ? repositoryBase
    : '/';
}

export function publicPath(path: string) {
  const cleanPath = path.replace(/^\/+/, '');
  const base = routerBasename().replace(/\/$/, '');
  return `${base}/${cleanPath}`;
}
