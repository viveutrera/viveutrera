import { ArrowRight, CalendarDays, ExternalLink, Headphones, Landmark, Map, Users } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PublicFooter } from '../../components/PublicFooter';
import { PublicTopNav } from '../../components/PublicTopNav';
import { ButtonLink } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { LoadingState } from '../../components/ui/States';
import { guideRepository } from '../../data/repositories';
import type { Collaborator, Language, LanguageCode, SiteContent } from '../../domain/types';
import { t } from '../../i18n/ui';
import { defaultLanguageCode, getPersistedLanguage, persistLanguage } from '../../lib/language';
import { mediaUrl } from '../../lib/media';
import { publicPath } from '../../lib/routing';
import { setSeo } from '../../lib/seo';

export function LandingPage() {
  const [languages, setLanguages] = useState<Language[]>([]);
  const [content, setContent] = useState<SiteContent>();
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [landingLanguage, setLandingLanguage] = useState<LanguageCode>(getPersistedLanguage() ?? defaultLanguageCode);

  useEffect(() => {
    Promise.all([
      guideRepository.getLanguages(),
      guideRepository.getCollaborators()
    ]).then(([languageData, collaboratorData]) => {
      setLanguages(languageData);
      setCollaborators(collaboratorData);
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
        <section className="section landing-language-section">
          <div className="language-grid">
            {languages.map((language) => (
              <Card key={language.id} className="language-card">
                <Link className="flag-link" to={`/guia/${language.code}`} onClick={() => persistLanguage(language.code)} aria-label={`Abrir guia en ${language.nativeName}`}>
                  <img className="flag" src={publicPath(flagPath(language.code, true))} alt={language.nativeName} />
                </Link>
                <p>{language.code === 'es' ? language.cardText.replace('espanol', 'español') : language.cardText}</p>
                <ButtonLink to={`/guia/${language.code}`} variant="primary" onClick={() => persistLanguage(language.code)}>
                  {language.cardButton} <ArrowRight size={16} />
                </ButtonLink>
              </Card>
            ))}
          </div>
        </section>

        <section className="section tours-section" aria-label={t(landingLanguage, 'tours')}>
          <div className="section-heading">
            <h2>{t(landingLanguage, 'tours')}</h2>
          </div>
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

function flagPath(language: LanguageCode, round: boolean) {
  return `flags/flag-${language}${round ? '-round' : ''}.png`;
}
