import { Check, CircleX, MapPin, Search, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigationType, useParams, useSearchParams } from 'react-router-dom';
import { GuideHeader } from '../../components/GuideHeader';
import { NearbyPlacesModal } from '../../components/NearbyPlacesModal';
import { PublicFooter } from '../../components/PublicFooter';
import { PublicTopNav } from '../../components/PublicTopNav';
import { PushSubscriptionControl } from '../../components/PushSubscriptionControl';
import { Button, ButtonLink } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState, LoadingState } from '../../components/ui/States';
import { guideRepository } from '../../data/repositories';
import type { ElementType, GuideElement, Language, LanguageCode, SiteContent } from '../../domain/types';
import { t } from '../../i18n/ui';
import { haversineDistanceMeters, type NearbyElement } from '../../lib/geolocation';
import { defaultLanguageCode, getPersistedLanguage, isLanguageCode, languageName, persistLanguage, resolveLanguage } from '../../lib/language';
import { mediaObjectKey, mediaUrl } from '../../lib/media';
import { PAGE_SIZE } from '../../lib/pagination';
import { guideCategoriesAnchor } from '../../lib/routing';
import { setAlternateLanguages, setSeo } from '../../lib/seo';

const GUIDE_STATE_KEY = 'viveutrera:guide-catalog-state';

interface SavedGuideState {
  language: LanguageCode;
  contentLanguage: LanguageCode;
  typeId: string;
  query: string;
  elements: GuideElement[];
  hasMore: boolean;
  scrollY: number;
}

export function GuidePage() {
  const { idioma = getPersistedLanguage() ?? defaultLanguageCode } = useParams();
  const [searchParams] = useSearchParams();
  const { state } = useLocation();
  const navigationType = useNavigationType();
  const startsNewCatalog = navigationType === 'PUSH' && state?.startsNewCatalog === true;
  const requestedLanguage = isLanguageCode(idioma) ? idioma : undefined;
  const requestedTypeId = searchParams.get('tipo') ?? '';
  const [content, setContent] = useState<SiteContent>();
  const [languages, setLanguages] = useState<Language[]>([]);
  const [language, setLanguage] = useState<LanguageCode>(requestedLanguage ?? defaultLanguageCode);
  const [contentLanguage, setContentLanguage] = useState<LanguageCode>(requestedLanguage ?? defaultLanguageCode);
  const [types, setTypes] = useState<ElementType[]>([]);
  const [elements, setElements] = useState<GuideElement[]>([]);
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [typeId, setTypeId] = useState('');
  const typeDialog = useRef<HTMLDialogElement>(null);
  const [typeCover, setTypeCover] = useState<{ key: string; imageKey?: string }>();
  const typeCoverKey = `${language}:${typeId}`;
  const [isReady, setReady] = useState(false);
  const [isInitialLoading, setInitialLoading] = useState(true);
  const [isLoadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [liveMessage, setLiveMessage] = useState('');
  const [isNearbyOpen, setNearbyOpen] = useState(false);
  const [isLocating, setLocating] = useState(false);
  const [nearbyResults, setNearbyResults] = useState<NearbyElement[]>([]);
  const [nearbyError, setNearbyError] = useState('');
  const sentinelRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef(0);
  const skipNextPageLoadRef = useRef(false);
  const elementCountRef = useRef(0);
  const hasMoreRef = useRef(true);
  const initialLoadingRef = useRef(true);
  const loadingMoreRef = useRef(false);
  const readyRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    readyRef.current = false;
    requestIdRef.current += 1;
    guideRepository.getLanguages().then((languageData) => {
      if (cancelled) return;
      const resolved = resolveLanguage(idioma, languageData);
      setLanguages(languageData);
      setLanguage(resolved);
      persistLanguage(resolved);

      Promise.all([
        guideRepository.getSiteContent(resolved),
        guideRepository.getElementTypes()
      ]).then(([siteData, typeData]) => {
        if (cancelled) return;
        const saved = startsNewCatalog ? undefined : readSavedGuideState(resolved);
        const nextTypeId = requestedTypeId && typeData.some((type) => type.id === requestedTypeId)
          ? requestedTypeId
          : saved && (saved.typeId === '' || typeData.some((type) => type.id === saved.typeId))
            ? saved.typeId
            : typeData[0]?.id ?? '';
        const canRestoreSavedState = Boolean(saved && saved.typeId === nextTypeId);

        setContent(siteData);
        setTypes(typeData);
        setTypeId(nextTypeId);
        if (saved && canRestoreSavedState) {
          skipNextPageLoadRef.current = true;
          setQuery(saved.query);
          setDebouncedQuery(saved.query);
          setElements(saved.elements);
          setContentLanguage(saved.contentLanguage);
          setHasMore(saved.hasMore);
          setInitialLoading(false);
          requestAnimationFrame(() => window.scrollTo({ top: saved.scrollY }));
        } else {
          setQuery('');
          setDebouncedQuery('');
          setElements([]);
          setContentLanguage(resolved);
          setHasMore(true);
          setInitialLoading(true);
        }
        setSeo({
          title: siteData.seoTitle,
          description: siteData.seoDescription,
          path: `/guia/${resolved}`,
          language: resolved,
          jsonLd: {
            '@context': 'https://schema.org',
            '@type': 'TouristDestination',
            name: siteData.cityTitle,
            description: siteData.seoDescription
          }
        });
        setAlternateLanguages((code) => `/guia/${code}`, languageData.map((item) => item.code));
        setReady(true);
        readyRef.current = true;
      });
    });
    return () => { cancelled = true; };
  }, [idioma, requestedTypeId, startsNewCatalog]);

  useEffect(() => {
    if (!isReady || !typeId) return;
    let cancelled = false;
    guideRepository.getElementPage(language, { offset: 0, limit: 1, typeId }).then(({ items }) => {
      if (cancelled) return;
      const cover = items[0]?.images[0];
      setTypeCover({ key: typeCoverKey, imageKey: cover ? mediaObjectKey(cover.mediaAsset, 'main') : undefined });
    }).catch(() => {
      if (!cancelled) setTypeCover({ key: typeCoverKey });
    });
    return () => { cancelled = true; };
  }, [isReady, language, typeCoverKey, typeId]);

  useEffect(() => {
    elementCountRef.current = elements.length;
  }, [elements.length]);

  useEffect(() => {
    hasMoreRef.current = hasMore;
    initialLoadingRef.current = isInitialLoading;
    loadingMoreRef.current = isLoadingMore;
    readyRef.current = isReady;
  }, [hasMore, isInitialLoading, isLoadingMore, isReady]);

  useEffect(() => {
    const debounce = window.setTimeout(() => setDebouncedQuery(query), 350);
    return () => window.clearTimeout(debounce);
  }, [query]);

  const persistCurrentState = useCallback((scrollY = window.scrollY) => {
    if (!isReady) return;
    writeSavedGuideState({
      language,
      contentLanguage,
      typeId,
      query,
      elements,
      hasMore,
      scrollY
    });
  }, [contentLanguage, elements, hasMore, isReady, language, query, typeId]);

  useEffect(() => {
    const remember = () => persistCurrentState(window.scrollY);
    window.addEventListener('pagehide', remember);
    return () => window.removeEventListener('pagehide', remember);
  }, [persistCurrentState]);

  const loadPage = useCallback(async (mode: 'reset' | 'append') => {
    if (!readyRef.current || (mode === 'append' && (!hasMoreRef.current || loadingMoreRef.current || initialLoadingRef.current))) return;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    const offset = mode === 'reset' ? 0 : elementCountRef.current;

    setLoadError('');
    if (mode === 'reset') {
      initialLoadingRef.current = true;
      setInitialLoading(true);
      setElements([]);
      elementCountRef.current = 0;
    } else {
      loadingMoreRef.current = true;
      setLoadingMore(true);
    }

    try {
      const page = await guideRepository.getElementPage(language, {
        offset,
        limit: PAGE_SIZE,
        typeId,
        search: debouncedQuery
      });
      if (requestId !== requestIdRef.current) return;
      setContentLanguage(page.contentLanguage);
      setHasMore(page.hasMore);
      hasMoreRef.current = page.hasMore;
      setElements((current) => {
        const next = mode === 'reset' ? page.items : appendUniqueElements(current, page.items);
        elementCountRef.current = next.length;
        if (mode === 'append' && page.items.length) setLiveMessage(`Se han cargado ${page.items.length} lugares mas.`);
        return next;
      });
    } catch (caught) {
      if (requestId !== requestIdRef.current) return;
      setLoadError(caught instanceof Error ? caught.message : 'No se pudieron cargar mas lugares.');
      if (mode === 'reset') {
        setHasMore(false);
        hasMoreRef.current = false;
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setInitialLoading(false);
        setLoadingMore(false);
        initialLoadingRef.current = false;
        loadingMoreRef.current = false;
      }
    }
  }, [debouncedQuery, language, typeId]);

  useEffect(() => {
    if (!isReady) return;
    if (skipNextPageLoadRef.current) {
      skipNextPageLoadRef.current = false;
      return;
    }
    loadPage('reset');
  }, [debouncedQuery, isReady, loadPage, typeId]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || isInitialLoading || isLoadingMore) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadPage('append');
    }, { rootMargin: '520px 0px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, isInitialLoading, isLoadingMore, loadPage]);

  function locateNearbyPlaces() {
    setNearbyOpen(true);
    setNearbyError('');
    setNearbyResults([]);

    if (!('geolocation' in navigator)) {
      setNearbyError(t(language, 'nearbyUnsupported'));
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const origin = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude
          };
          const candidates = await guideRepository.getNearbyElementCandidates(contentLanguage);
          const nearestCandidates = candidates
            .map((candidate) => ({
              candidate,
              distanceMeters: haversineDistanceMeters(origin, {
                latitude: candidate.latitude,
                longitude: candidate.longitude
              })
            }))
            .sort((left, right) => left.distanceMeters - right.distanceMeters)
            .slice(0, 3);
          const nearestElements = await guideRepository.getElementsByIds(contentLanguage, nearestCandidates.map((item) => item.candidate.id));
          const distances = new Map(nearestCandidates.map((item) => [item.candidate.id, item.distanceMeters]));
          const nearest = nearestElements.map((element) => ({
            element,
            distanceMeters: distances.get(element.id) ?? 0
          }));
          setNearbyResults(nearest);
          if (nearest.length === 0) setNearbyError(t(language, 'nearbyNoCoordinates'));
        } catch (caught) {
          setNearbyError(caught instanceof Error ? caught.message : t(language, 'nearbyUnavailable'));
        } finally {
          setLocating(false);
        }
      },
      (geolocationError) => {
        setNearbyError(geolocationErrorMessage(geolocationError, language));
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  if (!requestedLanguage) return <Navigate to={`/guia/${language}`} replace />;

  if (!content) return <LoadingState />;

  const isEmpty = !isInitialLoading && elements.length === 0;
  const typeOptions = [
    { id: '', label: t(language, 'all') },
    ...types.map((type) => ({ id: type.id, label: type.name[language] }))
  ];

  const selectedType = types.find((type) => type.id === typeId);
  const selectedCover = typeCover?.key === typeCoverKey ? typeCover.imageKey : undefined;
  const typeQuery = typeId ? `?tipo=${encodeURIComponent(typeId)}` : '';

  function openTypeFilter() {
    typeDialog.current?.showModal();
    typeDialog.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  return (
    <>
      <PublicTopNav current={language} languages={languages} pathForLanguage={(code) => `/guia/${code}${typeQuery}`} />
      <main className="guide-page">
        <GuideHeader
          title={selectedType?.name[language] ?? (types.length ? t(language, 'all') : content.cityTitle)}
          description={selectedType ? selectedType.description[language] || selectedType.description.es : content.cityText}
          imageKey={selectedCover ?? content.cityImageObjectKey}
        />
        <PushSubscriptionControl language={language} placement="guide" />
        {contentLanguage !== language ? (
          <div className="notice" role="status">
            No hay elementos publicados en {languageName(language, languages)}. Mostrando contenido en {languageName(contentLanguage, languages)}.
          </div>
        ) : null}

        <section className="guide-tools" aria-label="Filtros">
          <div className="guide-search-row">
            <div className="search-box guide-search-box">
              <Search size={18} aria-hidden="true" />
              <input
                ref={searchInputRef}
                aria-label={t(language, 'search')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t(language, 'search')}
              />
              {query.length > 0 ? (
                <button
                  type="button"
                  className="guide-search-clear"
                  aria-label={t(language, 'clearSearch')}
                  onClick={() => {
                    setQuery('');
                    setDebouncedQuery('');
                    searchInputRef.current?.focus();
                  }}
                >
                  <CircleX size={20} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            {types.length > 0 ? (
              <button
                type="button"
                className="button button-secondary guide-type-toggle"
                aria-label={t(language, 'elementTypes')}
                aria-haspopup="dialog"
                aria-controls="guide-type-options"
                onClick={openTypeFilter}
              >
                <SlidersHorizontal size={22} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <div className="guide-actions">
            <Button type="button" variant="secondary" onClick={locateNearbyPlaces} icon={<MapPin size={18} />} aria-describedby="nearby-privacy">
              {t(language, 'whatIsNearby')}
            </Button>
            <small id="nearby-privacy">{t(language, 'nearbyPrivacy')}</small>
            <ButtonLink className="guide-back-link" to={`/preview#${guideCategoriesAnchor}`} variant="secondary">
              {t(language, 'back')}
            </ButtonLink>
          </div>
          <dialog id="guide-type-options" className="modal native-modal guide-type-dialog" ref={typeDialog} aria-labelledby="guide-type-title">
            <div className="modal-header">
              <h2 id="guide-type-title">{t(language, 'elementTypes')}</h2>
              <Button type="button" variant="ghost" onClick={() => typeDialog.current?.close()}>{t(language, 'close')}</Button>
            </div>
            <div className="guide-type-options">
              {typeOptions.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  className={`button ${typeId === id ? 'button-primary' : 'button-secondary'}`}
                  aria-pressed={typeId === id}
                  onClick={() => {
                    setTypeId(id);
                    typeDialog.current?.close();
                  }}
                >
                  {label}
                  {typeId === id ? <Check size={18} aria-hidden="true" /> : null}
                </button>
              ))}
            </div>
          </dialog>
        </section>

        {isInitialLoading ? (
          <LoadingState label="Cargando lugares" />
        ) : null}

        {loadError && elements.length === 0 ? (
          <EmptyState title="No se pudo cargar" message={loadError} />
        ) : null}

        {isEmpty && !loadError ? (
          <EmptyState title={t(language, 'noResults')} message="Prueba con otra busqueda o elimina filtros." />
        ) : null}

        {elements.length ? (
          <>
            <section className="element-grid">
              {elements.map((element) => {
                const translation = element.translations[contentLanguage];
                const cover = element.images.find((image) => image.isCover) ?? element.images[0];
                const detailPath = `/guia/${language}/elemento/${element.slug}${typeId ? `?tipo=${encodeURIComponent(typeId)}` : ''}`;
                return (
                  <Card key={element.id} className="element-card">
                    <Link to={detailPath} className="element-card-media" aria-label={translation.name} onClick={() => persistCurrentState()}>
                      {cover ? <img src={mediaUrl(mediaObjectKey(cover.mediaAsset, 'thumbnail'))} alt={cover.translations[contentLanguage].altText} loading="lazy" /> : <div className="media-placeholder">Sin imagen</div>}
                    </Link>
                    <div>
                      <h2><Link to={detailPath} onClick={() => persistCurrentState()}>{translation.name}</Link></h2>
                      <p>{translation.shortText}</p>
                    </div>
                  </Card>
                );
              })}
            </section>
            <div className="guide-load-more" ref={sentinelRef}>
              {isLoadingMore ? <p role="status">Cargando mas lugares...</p> : null}
              {loadError && elements.length ? <p className="state state-error" role="alert">{loadError}</p> : null}
              {hasMore ? (
                <Button type="button" variant="secondary" onClick={() => loadPage('append')} disabled={isLoadingMore || isInitialLoading}>
                  {isLoadingMore ? 'Cargando...' : 'Mostrar mas lugares'}
                </Button>
              ) : null}
            </div>
            <p className="sr-only" aria-live="polite">{liveMessage}</p>
          </>
        ) : null}
      </main>
      <NearbyPlacesModal
        isOpen={isNearbyOpen}
        language={language}
        contentLanguage={contentLanguage}
        results={nearbyResults}
        types={types}
        isLocating={isLocating}
        error={nearbyError}
        selectedTypeId={typeId}
        onRelocate={locateNearbyPlaces}
        onClose={() => setNearbyOpen(false)}
      />
      <PublicFooter />
    </>
  );
}

function appendUniqueElements(current: GuideElement[], incoming: GuideElement[]) {
  const existing = new Set(current.map((element) => element.id));
  return [...current, ...incoming.filter((element) => !existing.has(element.id))];
}

function readSavedGuideState(language: LanguageCode): SavedGuideState | undefined {
  try {
    const raw = sessionStorage.getItem(GUIDE_STATE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as SavedGuideState;
    if (parsed.language !== language || !Array.isArray(parsed.elements)) return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

function writeSavedGuideState(state: SavedGuideState) {
  try {
    sessionStorage.setItem(GUIDE_STATE_KEY, JSON.stringify(state));
  } catch {
    return;
  }
}

function geolocationErrorMessage(error: GeolocationPositionError, language: LanguageCode) {
  if (error.code === error.PERMISSION_DENIED) return t(language, 'nearbyPermissionDenied');
  if (error.code === error.POSITION_UNAVAILABLE) return t(language, 'nearbyUnavailable');
  if (error.code === error.TIMEOUT) return t(language, 'nearbyTimeout');
  return t(language, 'nearbyUnavailable');
}
