import { ArrowLeft, ChevronDown, Globe2, Headphones, Plus, Search } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  formatLanguageLabel, getGuideContent, locationText, rememberLanguage, storedLanguage,
  type Category, type GuideContent,
} from './content';
import { LocationAudio } from './LocationAudio';
import { LocationDetails } from './LocationDetails';
import { NearbyLocations } from './NearbyLocations';
import { OfflineManager } from './offline/OfflineManager';
import { InstallAppButton } from './offline/InstallAppButton';
import { useAppInstall, type AppInstall } from './offline/useAppInstall';
import { builtInMessage } from './messages';
import { emptyLibrary, offlineGuide, type OfflineLibrary } from './offline/model';
import { readLibrary } from './offline/store';
import { GuideImage } from './offline/media';
import { CategoryIcon } from './CategoryIcon';

const categoryPath = (id: string) => '?' + new URLSearchParams({ categoria: id });

const normalizeSearch = (value: string) =>
  value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function Guide() {
  const [params] = useSearchParams();
  const [remote, setRemote] = useState<GuideContent>();
  const [failed, setFailed] = useState(false);
  const [checking, setChecking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [preference, setPreference] = useState(storedLanguage);
  const [library, setLibrary] = useState(emptyLibrary);
  const [storageError, setStorageError] = useState(false);
  const install = useAppInstall();
  const packages = params.has('sin-conexion');
  const saved = offlineGuide(library, preference);
  const snapshot = remote ?? saved?.guide;
  const preferred = remote ? remote.languages.find((language) => language.active && language.code === preference)?.code ?? remote.defaultLanguage : saved?.code;

  const refreshLibrary = useCallback(async () => {
    try {
      setLibrary(await readLibrary());
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, []);

  const checkCatalog = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => { void refreshLibrary(); }, [refreshLibrary]);

  useEffect(() => {
    let lastReturn = Date.now();
    function onReturn() {
      if (document.visibilityState === 'hidden' || Date.now() - lastReturn < 1000) return;
      lastReturn = Date.now();
      void refreshLibrary();
      if (navigator.onLine) checkCatalog();
    }
    const offline = () => {
      setRemote(undefined);
      setFailed(true);
      checkCatalog();
    };
    window.addEventListener('online', checkCatalog);
    window.addEventListener('offline', offline);
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('online', checkCatalog);
      window.removeEventListener('offline', offline);
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [checkCatalog, refreshLibrary]);

  useEffect(() => {
    const controller = new AbortController();
    if (!navigator.onLine) {
      setRemote(undefined);
      setChecking(false);
      setFailed(true);
      return;
    }

    setChecking(true);
    const timeout = window.setTimeout(() => {
      controller.abort();
      setRemote(undefined);
      setFailed(true);
      setChecking(false);
    }, 8000);
    getGuideContent(controller.signal).then((content) => {
      if (!controller.signal.aborted) {
        setRemote((current) => JSON.stringify(current) === JSON.stringify(content) ? current : content);
        setFailed(false);
      }
    }).catch(() => {
      if (!controller.signal.aborted) {
        setRemote(undefined);
        setFailed(true);
      }
    }).finally(() => {
      window.clearTimeout(timeout);
      if (!controller.signal.aborted) setChecking(false);
    });
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [attempt]);

  if (snapshot && preferred) return (
    <PublicGuide content={snapshot} install={install} preferred={preferred} offline={!remote} packages={packages}
      library={library} storageError={storageError} refreshLibrary={refreshLibrary} checking={checking} checkCatalog={checkCatalog}
      onLanguage={(code) => { setPreference(code); rememberLanguage(code); }} />
  );

  const t = (key: string) => builtInMessage(preference ?? 'es', key) ?? key;
  return (
    <div className="public-guide">
      <PublicHeader />
      <main className="container main-content">
        {packages ? (
          <>
            <Link className="back-link" to="/">{t('back')}</Link>
            <OfflineManager content={remote} library={library} storageError={storageError}
              refresh={refreshLibrary} checking={checking} checkCatalog={checkCatalog} t={t} />
            <InstallAppButton install={install} t={t} />
          </>
        ) : (
          <>
            <h1 className="sr-only">Vive Utrera Acoge</h1>
            {failed ? (
              <>
                <p role="alert">No se pudo cargar la guía. Conéctate para descargar algún idioma.</p>
                <button className="button" onClick={() => { setFailed(false); setAttempt((value) => value + 1); }}>
                  Volver a intentar
                </button>
              </>
            ) : <p role="status">Cargando la guía…</p>}
          </>
        )}
      </main>
      <PublicFooter label={t('offline.access')} nearbyLabel={t('nearby.title')} categoryId={params.get('categoria')} />
    </div>
  );
}

interface PublicGuideProps {
  content: GuideContent;
  install: AppInstall;
  preferred: string;
  offline: boolean;
  packages: boolean;
  library: OfflineLibrary;
  storageError: boolean;
  refreshLibrary: () => Promise<void>;
  checking: boolean;
  checkCatalog: () => void;
  onLanguage: (code: string) => void;
}

function PublicGuide({
  content, install, preferred, offline, packages, library, storageError, refreshLibrary, checking, checkCatalog, onLanguage,
}: PublicGuideProps) {
  const [search, setSearch] = useState('');
  const [params] = useSearchParams();
  const { defaultLanguage, messages } = content;
  const languages = content.languages.filter((language) => language.active);
  const choices = offline ? languages.filter((language) => library.packs.some((pack) => pack.language.code === language.code)) : languages;

  const textLanguage = languages.find((language) => language.code === preferred)?.textEnabled
    ? preferred : defaultLanguage;
  const uiLanguage = messages[textLanguage] ? textLanguage : defaultLanguage;
  const languageNames = new Map(languages.map((language) => [language.code, language.label]));
  const t = (key: string) => messages[uiLanguage]?.[key] ?? messages[defaultLanguage]?.[key] ?? builtInMessage(uiLanguage, key) ?? key;

  useEffect(() => {
    document.documentElement.lang = uiLanguage;
  }, [uiLanguage]);

  const categoryName = (category: Category) =>
    category.names[textLanguage] ?? category.names[defaultLanguage] ?? '';
  const locations = content.locations.flatMap((location) => {
    const text = locationText(location, textLanguage, defaultLanguage);
    return text ? [{ ...location, ...text }] : [];
  });
  const nearby = params.has('cerca');
  const locationId = params.get('lugar');
  const categoryId = params.get('categoria');
  const location = locations.find((entry) => entry.id === locationId);
  const category = content.categories.find((entry) => entry.id === categoryId);
  const term = normalizeSearch(search.trim());
  const backToCategory = locationId && category && (!location || location.categoryId === category.id)
    ? categoryPath(category.id) : undefined;

  const cards = (entries: typeof locations, featured = false) => (
    <ul className="cards">
      {entries.map((entry) => {
        const cardCategory = content.categories.find((item) => item.id === entry.categoryId);
        const link = new URLSearchParams({ lugar: entry.id });
        if (category?.id === entry.categoryId) link.set('categoria', category.id);
        return (
          <li key={entry.id}>
            <Link className={featured ? 'card card-featured' : 'card'} to={'?' + link}>
              {featured && entry.imagePath
                ? <GuideImage className="card-photo" path={entry.imagePath} offline={offline} />
                : <CategoryIcon icon={cardCategory?.icon} slug={cardCategory?.id} />}
              <span className="card-copy">
                <strong lang={entry.language}>{entry.translation.name}</strong>
                {featured && <span lang={entry.language}>{entry.translation.description}</span>}
              </span>
              {entry.audios.some((audio) => languageNames.has(audio.language)) && (
                <Headphones className="card-audio" size={20} aria-label={t('audio.available')} />
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );

  const featured = locations.filter((entry) => entry.featured);
  const matches = locations.filter((entry) => {
    const category = content.categories.find((item) => item.id === entry.categoryId);
    const fields = [entry.translation.name, entry.translation.description, category ? categoryName(category) : ''];
    return fields.some((field) => normalizeSearch(field).includes(term));
  });

  return (
    <div className="public-guide">
      <PublicHeader onHome={() => setSearch('')}>
        <label className="language-control">
          <Globe2 size={22} aria-hidden="true" />
          <ChevronDown size={16} aria-hidden="true" />
          <span className="sr-only">{t('language.select')}</span>
          <select value={preferred} onChange={(event) => onLanguage(event.target.value)}>
            {choices.map((language) => (
              <option key={language.code} value={language.code}>
                {formatLanguageLabel(language.label, language.icon)}{language.textEnabled ? '' : ' · ' + t('language.audioOnly')}
              </option>
            ))}
          </select>
        </label>
      </PublicHeader>

      <main className="container main-content">
        {offline && <p className="notice" role="status">{t('offline.using')}</p>}
        {packages ? (
          <>
            <Link className="back-link" to="/"><ArrowLeft aria-hidden="true" size={18} />{t('back')}</Link>
            <OfflineManager content={offline ? undefined : content} library={library} storageError={storageError}
              refresh={refreshLibrary} checking={checking} checkCatalog={checkCatalog} t={t} />
          </>
        ) : nearby ? (
          <>
            <Link className="back-link" to={categoryId ? categoryPath(categoryId) : '/'}>
              <ArrowLeft aria-hidden="true" size={18} />{t('back')}
            </Link>
            {categoryId && !category ? <h1>{t('missing')}</h1> : (
              <NearbyLocations key={categoryId ? 'category:' + categoryId : 'all'} categoryName={category && categoryName(category)} t={t}
                locations={category ? locations.filter((entry) => entry.categoryId === category.id) : locations}>
                {cards}
              </NearbyLocations>
            )}
          </>
        ) : locationId || categoryId ? (
          <>
            <Link className="back-link" to={backToCategory ?? '/'}
              onClick={() => { if (!backToCategory) setSearch(''); }}>
              <ArrowLeft aria-hidden="true" size={18} />{t('back')}
            </Link>
            {locationId && location && (
              <article className="detail">
                <div className="location-heading">
                  {location.imagePath && <GuideImage className="location-photo" path={location.imagePath} offline={offline} />}
                  <h1 lang={location.language}>{location.translation.name}</h1>
                </div>
                {location.language !== preferred && (
                  <p className="notice">{t('language.textIn')} {languageNames.get(location.language) ?? location.language}</p>
                )}
                {location.translation.description && (
                  <p className="description" lang={location.language}>{location.translation.description}</p>
                )}
                <LocationAudio key={`${location.id}/${preferred}`} location={location}
                  languages={languages} preferred={preferred} offline={offline} t={t} />
                <LocationDetails location={location} t={t} />
              </article>
            )}
            {!locationId && category && (
              <section>
                <h1>{categoryName(category)}</h1>
                {locations.some((entry) => entry.categoryId === category.id)
                  ? cards(locations.filter((entry) => entry.categoryId === category.id))
                  : <p>{t('home.empty')}</p>}
              </section>
            )}
            {(locationId ? !location : !category) && <h1>{t('missing')}</h1>}
          </>
        ) : (
          <>
            <h1 className="sr-only">Vive Utrera Acoge</h1>
            <label className="search">
              <Search size={22} aria-hidden="true" />
              <span className="sr-only">{t('home.search')}</span>
              <input type="search" value={search} placeholder={t('home.search')}
                onChange={(event) => setSearch(event.target.value)} />
            </label>

            {term ? (
              <section className="section">
                <h2>{t('home.results')}</h2>
                {matches.length ? cards(matches) : <p role="status">{t('home.noResults')}</p>}
              </section>
            ) : (
              <>
                {featured.length > 0 && (
                  <section className="section">
                    <h2>{t('home.featured')}</h2>
                    {cards(featured, true)}
                  </section>
                )}
                <section className="section">
                  <h2>{t('home.categories')}</h2>
                  {content.categories.length === 0 && <p>{t('home.empty')}</p>}
                  <ul className="cards categories">
                    {content.categories.map((entry) => (
                      <li key={entry.id}>
                        <Link className="card" to={`?categoria=${encodeURIComponent(entry.id)}`}>
                          <CategoryIcon icon={entry.icon} slug={entry.id} />
                          <strong>{categoryName(entry)}</strong>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              </>
            )}
          </>
        )}
        {content.demo && <p className="demo-note">{t('demo')}</p>}
        {packages && <InstallAppButton install={install} t={t} />}
      </main>
      <PublicFooter label={t('offline.access')} nearbyLabel={t('nearby.title')} categoryId={categoryId} />
    </div>
  );
}

function PublicHeader({ children, onHome }: { children?: ReactNode; onHome?: () => void }) {
  return (
    <header className="site-header public-header">
      <div className="container header-content">
        <Link className="wordmark public-wordmark" to="/" onClick={onHome}>
          <span>Vive Utrera <strong>Acoge</strong></span>
          <Plus className="brand-cross" size={17} strokeWidth={3.5} aria-hidden="true" />
        </Link>
        <div className="public-header-actions">
          <a className="public-admin-link" href={import.meta.env.BASE_URL + 'admin/'}>Administración</a>
          {children}
        </div>
      </div>
    </header>
  );
}

function PublicFooter({ label, nearbyLabel, categoryId }: { label: string; nearbyLabel: string; categoryId: string | null }) {
  const nearby = new URLSearchParams({ cerca: '1', ...(categoryId && { categoria: categoryId }) });
  return (
    <footer className="site-footer">
      <div className="container footer-content">
        <Link to="?sin-conexion=1">{label}</Link>
        <Link to={'?' + nearby}>{nearbyLabel}</Link>
      </div>
    </footer>
  );
}
