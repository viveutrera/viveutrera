export interface Language {
  code: string;
  label: string;
  icon?: string | null;
  active: boolean;
  textEnabled: boolean;
}

export function formatLanguageLabel(name: string, icon?: string | null) {
  const symbol = icon?.trim();
  return symbol ? symbol + ' ' + name : name;
}

export interface Category {
  id: string;
  icon: string;
  names: Record<string, string>;
}

export interface LocationTranslation {
  name: string;
  description: string;
  status: 'pending' | 'review' | 'published';
  directions?: string | null;
  additionalInfo?: string | null;
}

export interface Audio {
  id: string;
  language: string;
  title: string;
  path: string;
}

export interface Location {
  id: string;
  categoryId: string;
  featured: boolean;
  address?: string | null;
  phone?: string | null;
  website?: string | null;
  schedule?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  imagePath?: string | null;
  translations: Record<string, LocationTranslation>;
  audios: Audio[];
}

export interface GuideContent {
  defaultLanguage: string;
  demo?: boolean;
  languages: Language[];
  messages: Record<string, Record<string, string>>;
  categories: Category[];
  locations: Location[];
}

export async function getGuideContent(signal: AbortSignal): Promise<GuideContent> {
  const projectUrl = import.meta.env.VITE_ACOGIDA_SUPABASE_URL?.trim();
  const publicKey = import.meta.env.VITE_ACOGIDA_SUPABASE_PUBLIC_KEY?.trim();

  if (!projectUrl && !publicKey) {
    const response = await fetch(import.meta.env.BASE_URL + 'demo/guide.json', {
      cache: 'no-store',
      signal,
    });
    if (!response.ok) throw new Error('No se pudo cargar la demostración.');
    return { ...await response.json(), demo: true };
  }

  if (!projectUrl || !publicKey) {
    throw new Error('Falta configurar la URL o la clave pública de Supabase.');
  }

  const endpoint = new URL('/rest/v1/rpc/acogida_public_guide', projectUrl);
  const response = await fetch(endpoint, {
    headers: { apikey: publicKey },
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw new Error('No se pudo consultar el catálogo de Acogida.');
  const content: GuideContent = await response.json();
  if (!content.languages.some((language) =>
    language.code === content.defaultLanguage && language.active && language.textEnabled
  )) {
    throw new Error('El catálogo necesita un idioma de texto activo y predeterminado.');
  }
  return content;
}

export function locationText(location: Location, preferred: string, fallback: string) {
  const translation = location.translations[preferred];
  if (translation?.status === 'published') return { translation, language: preferred };

  const fallbackTranslation = location.translations[fallback];
  if (fallbackTranslation?.status === 'published') {
    return { translation: fallbackTranslation, language: fallback };
  }

  return undefined;
}

export const languageStorageKey = 'vive-utrera-acogida-language';

export function storedLanguage() {
  try {
    return localStorage.getItem(languageStorageKey);
  } catch {
    return null;
  }
}

export function rememberLanguage(code: string) {
  try {
    localStorage.setItem(languageStorageKey, code);
  } catch {
    // Language selection still works for the current session.
  }
}
