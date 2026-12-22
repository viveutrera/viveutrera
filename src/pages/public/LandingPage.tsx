import { ArrowRight, CalendarDays, ExternalLink, Headphones, HandCoins, Handshake, HeartHandshake, Landmark, Map, Newspaper, Users } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BlogFeaturedCard } from '../../components/blog/BlogFeaturedCard';
import { GuideHeader } from '../../components/GuideHeader';
import { PublicFooter } from '../../components/PublicFooter';
import { PublicTopNav } from '../../components/PublicTopNav';
import { ButtonLink } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { LoadingState } from '../../components/ui/States';
import { guideRepository } from '../../data/repositories';
import type { Collaborator, ElementType, Language, LanguageCode, SiteContent } from '../../domain/types';
import { t } from '../../i18n/ui';
import { defaultLanguageCode, getPersistedLanguage, persistLanguage } from '../../lib/language';
import { mediaUrl } from '../../lib/media';
import { guideCategoriesAnchor, publicPath } from '../../lib/routing';
import { setSeo } from '../../lib/seo';

const quickLinks = [
  { label: 'VU-Acoge', icon: HeartHandshake },
  { label: 'Asociación', icon: Users }
];

const communityLinks = [
  { to: '/donativos', label: 'Donativos', icon: HandCoins },
  { to: '/colaboradores', label: 'Colaboradores', icon: Handshake },
  { to: '/host/login', label: 'Anfitriones', icon: Users }
];

export function LandingPage() {
  const { hash, key } = useLocation();
  const guideHeading = useRef<HTMLHeadingElement>(null);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [types, setTypes] = useState<ElementType[]>([]);
  const [content, setContent] = useState<SiteContent>();
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [landingLanguage, setLandingLanguage] = useState<LanguageCode>(getPersistedLanguage() ?? defaultLanguageCode);

  useEffect(() => {
    Promise.all([
      guideRepository.getLanguages(),
      guideRepository.getCollaborators(),
      guideRepository.getElementTypes()
    ]).then(([languageData, collaboratorData, typeData]) => {
      setLanguages(languageData);
      setCollaborators(collaboratorData);
      setTypes(typeData);
    });
  }, []);

  useEffect(() => {
    guideRepository.getSiteContent(landingLanguage).then((siteData) => {
      setContent(siteData);
      setSeo({
        title: siteData.seoTitle,
        description: siteData.seoDescription,
        path: '/',
        language: landingLanguage,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'TouristInformationCenter',
          name: 'Vive Utrera',
          description: siteData.seoDescription,
          url: import.meta.env.VITE_SITE_URL || 'https://viveutrera.github.io/viveutrera'
        }
      });
    });
  }, [landingLanguage]);

  const categoriesReady = Boolean(content && types.length);

  useEffect(() => {
    if (!categoriesReady || hash !== '#' + guideCategoriesAnchor) return;
    guideHeading.current?.focus({ preventScroll: true });
    guideHeading.current?.scrollIntoView({ block: 'start' });
  }, [categoriesReady, hash, key]);

  function changeLandingLanguage(language: LanguageCode) {
    setLandingLanguage(language);
    persistLanguage(language);
  }

  if (!content) return <LoadingState label="Preparando Vive Utrera" />;
  const auxiliaryCollaborators = collaborators.filter((collaborator) => collaborator.isSpecial && collaborator.isAuxiliary);
  const specialCollaborators = collaborators.filter((collaborator) => collaborator.isSpecial && !collaborator.isAuxiliary);
  const generalCollaborators = collaborators.filter((collaborator) => !collaborator.isSpecial);

  return (
    <>
      <PublicTopNav current={landingLanguage} languages={languages} onLanguageSelect={changeLandingLanguage} />
      <header
        className={`hero ${content.heroImageObjectKey ? 'hero-with-media' : ''}`}
        style={content.heroImageObjectKey ? { '--hero-image': `url(${mediaUrl(content.heroImageObjectKey)})` } as CSSProperties : undefined}
      >
        <div className="hero-content hero-brand-lockup">
          <img className="hero-mark" src={content.heroLogoObjectKey ? mediaUrl(content.heroLogoObjectKey) : publicPath('brand/logo-vive-utrera.png')} alt="" aria-hidden="true" />
          <div className="hero-wordmark">
            <h1 className="sr-only">{content.heroTitle}</h1>
            <p className="hero-wordmark-title" aria-hidden="true">
              <span>VIVE</span>
              <span>UTRERA</span>
            </p>
            <p className="hero-slogan">{content.heroSlogan}</p>
            <p className="hero-description">{content.heroDescription}</p>
          </div>
        </div>
      </header>

      <main>
        <div className="section landing-guide-section">
          <GuideHeader
            title={content.cityTitle}
            description={content.cityText}
            imageKey={content.cityImageObjectKey}
            isLanding
          />

          {types.length > 0 ? (
            <section aria-labelledby={guideCategoriesAnchor}>
              <div className="section-heading">
                <h2 id={guideCategoriesAnchor} className="landing-guide-heading" ref={guideHeading} tabIndex={-1}>
                  {t(landingLanguage, 'guideTitle')}
                </h2>
              </div>
              <nav className="landing-type-grid" aria-label={t(landingLanguage, 'elementTypes')}>
                {types.slice(0, 6).map((type) => (
                  <Link
                    key={type.id}
                    className="card landing-type-card"
                    state={{ startsNewCatalog: true }}
                    to={`/guia/${landingLanguage}?tipo=${encodeURIComponent(type.id)}`}
                  >
                    <strong>{type.name[landingLanguage]}</strong>
                    <ArrowRight size={18} aria-hidden="true" />
                    <p>{type.description[landingLanguage] || type.description.es}</p>
                  </Link>
                ))}
              </nav>
            </section>
          ) : null}

          <nav className="card landing-quick-links" aria-label={t(landingLanguage, 'quickLinks')}>
            <Link to="/blog">
              <Newspaper size={24} aria-hidden="true" />
              <span>Noticias</span>
            </Link>
            {quickLinks.map(({ label, icon: Icon }) => (
              <a key={label} href="https://viveutrera.es">
                <Icon size={24} aria-hidden="true" />
                <span>{label}</span>
              </a>
            ))}
          </nav>
        </div>

        <BlogFeaturedCard />

        <div className="section landing-community-section">
          <nav className="card landing-quick-links" aria-label="Donativos, colaboradores y anfitriones">
            {communityLinks.map(({ to, label, icon: Icon }) => (
              <Link key={to} to={to}>
                <Icon size={24} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            ))}
          </nav>
        </div>

        <section className="section tours-section" aria-label={t(landingLanguage, 'tours')}>
          <div className="tour-action-grid">
            <Card className="tour-action-card">
              <Users size={32} />
              <h3>{t(landingLanguage, 'joinTour')}</h3>
              <p>{t(landingLanguage, 'joinTourText')}</p>
              <ButtonLink to="/tours">{t(landingLanguage, 'joinTour')}</ButtonLink>
            </Card>
            <Card className="tour-action-card">
              <Map size={32} />
              <h3>{t(landingLanguage, 'routes')}</h3>
              <p>{t(landingLanguage, 'routesCardText')}</p>
              <ButtonLink to="/rutas">{t(landingLanguage, 'viewRoutes')}</ButtonLink>
            </Card>
          </div>
        </section>

        <section className="section feature-section" aria-label="Funciones principales">
          <div className="feature-strip">
            <article>
              <span className="feature-icon"><Headphones size={34} /></span>
              <div>
                <h2>AUDIOGUÍAS</h2>
                <p>Recorridos con relatos sonoros para escuchar a tu ritmo.</p>
              </div>
            </article>
            <article>
              <span className="feature-icon"><Landmark size={34} /></span>
              <div>
                <h2>HISTORIA</h2>
                <p>Un viaje riguroso por los siglos de huella cultural.</p>
              </div>
            </article>
            <article>
              <span className="feature-icon"><CalendarDays size={34} /></span>
              <div>
                <h2>FIESTAS Y TRADICIONES</h2>
                <p>Mantente al día con nuestras tradiciones más arraigadas.</p>
              </div>
            </article>
          </div>
        </section>

        <section className="section section-stone">
          <div className="section-heading">
            <h2>{content.collaboratorSectionTitle || 'Colaboradores'}</h2>
          </div>
          {auxiliaryCollaborators.length ? (
            <CollaboratorCarousel
              collaborators={auxiliaryCollaborators}
              language={landingLanguage}
              label="Colaboradores auxiliares"
              showThankYouText
            />
          ) : null}
          {generalCollaborators.length ? (
            <CollaboratorCarousel collaborators={generalCollaborators} language={landingLanguage} label="Colaboradores" />
          ) : null}
          {content.collaboratorSectionText ? <p className="collaborator-section-text">{content.collaboratorSectionText}</p> : null}
          {specialCollaborators.length ? (
            <div className="special-collaborators" aria-label="Colaboradores especiales">
              {specialCollaborators.map((collaborator) => (
                <SpecialCollaboratorCard key={collaborator.id} collaborator={collaborator} language={landingLanguage} />
              ))}
            </div>
          ) : null}
          {!auxiliaryCollaborators.length && !generalCollaborators.length && !specialCollaborators.length ? (
            <p className="hint">Los colaboradores se mostraran cuando esten configurados.</p>
          ) : null}
        </section>
      </main>
      <PublicFooter />
    </>
  );
}

function SpecialCollaboratorCard({ collaborator, language }: { collaborator: Collaborator; language: LanguageCode }) {
  const translation = collaboratorTranslation(collaborator, language);
  const content = (
    <>
      {collaborator.mediaAsset ? <img src={mediaUrl(collaborator.mediaAsset.objectKey)} alt={translation.displayName} loading="lazy" /> : null}
      <div>
        {collaborator.showName ? <h3>{translation.displayName}</h3> : null}
        {translation.thankYouText ? <p>{translation.thankYouText}</p> : null}
      </div>
      {collaborator.url ? (
        <a className="special-collaborator-link-icon" href={collaborator.url} target="_blank" rel="noreferrer" aria-label={`Abrir ${translation.displayName}`}>
          <ExternalLink size={18} aria-hidden="true" />
        </a>
      ) : null}
    </>
  );

  return <article className="special-collaborator">{content}</article>;
}

function CollaboratorCarousel({ collaborators, language, label, showThankYouText = false }: {
  collaborators: Collaborator[];
  language: LanguageCode;
  label: string;
  showThankYouText?: boolean;
}) {
  return (
    <div className="collaborator-carousel" aria-label={label}>
      <div className={collaborators.length > 1 ? 'collaborator-track is-animated' : 'collaborator-track'}>
        {collaborators.map((collaborator) => (
          <CollaboratorCard key={collaborator.id} collaborator={collaborator} language={language} showThankYouText={showThankYouText} />
        ))}
        {collaborators.length > 1 ? collaborators.map((collaborator) => (
          <CollaboratorCard key={`${collaborator.id}-copy`} collaborator={collaborator} language={language} showThankYouText={showThankYouText} ariaHidden />
        )) : null}
      </div>
    </div>
  );
}

function CollaboratorCard({ collaborator, language, ariaHidden = false, showThankYouText = false }: {
  collaborator: Collaborator;
  language: LanguageCode;
  ariaHidden?: boolean;
  showThankYouText?: boolean;
}) {
  const translation = collaboratorTranslation(collaborator, language);
  const content = (
    <>
      {collaborator.mediaAsset ? <img src={mediaUrl(collaborator.mediaAsset.objectKey)} alt={translation.displayName} loading="lazy" /> : null}
      {collaborator.showName ? <span>{translation.displayName}</span> : null}
      {showThankYouText && translation.thankYouText ? <p className="collaborator-thanks-line">{translation.thankYouText}</p> : null}
      {collaborator.url ? <ExternalLink size={14} /> : null}
    </>
  );

  return collaborator.url ? (
    <a className="collaborator" href={collaborator.url} target="_blank" rel="noreferrer" aria-label={translation.displayName} aria-hidden={ariaHidden} tabIndex={ariaHidden ? -1 : undefined}>
      {content}
    </a>
  ) : (
    <div className="collaborator" aria-label={translation.displayName} aria-hidden={ariaHidden}>
      {content}
    </div>
  );
}

function collaboratorTranslation(collaborator: Collaborator, language: LanguageCode) {
  return collaborator.translations[language] ?? collaborator.translations.es;
}
