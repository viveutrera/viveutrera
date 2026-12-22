import { CalendarDays, Headphones, Landmark } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PublicFooter } from '../../components/PublicFooter';
import { PublicTopNav } from '../../components/PublicTopNav';
import { ButtonLink } from '../../components/ui/Button';
import { guideRepository } from '../../data/repositories';
import type { Language, LanguageCode } from '../../domain/types';
import { defaultLanguageCode, getPersistedLanguage } from '../../lib/language';
import { associationAboutPath, guideStartPath, publicPath } from '../../lib/routing';
import { setSeo } from '../../lib/seo';

const activities = [
  { title: 'Audioguías', description: 'Recorridos con relatos sonoros para escuchar a tu ritmo.', icon: Headphones },
  { title: 'Historia', description: 'Un viaje riguroso por los siglos de huella cultural.', icon: Landmark },
  { title: 'Fiestas y tradiciones', description: 'Mantente al día con nuestras tradiciones más arraigadas.', icon: CalendarDays }
];

export function AboutPage() {
  const [language, setLanguage] = useState<LanguageCode>(() => getPersistedLanguage() ?? defaultLanguageCode);
  const [languages, setLanguages] = useState<Language[]>([]);

  useEffect(() => {
    window.scrollTo(0, 0);
    setSeo({
      title: 'Quiénes somos | Vive Utrera',
      description: 'Conoce la Asociación Vive Utrera y su guía audiovisual sobre el patrimonio, la historia y las tradiciones de la ciudad.',
      path: associationAboutPath,
      language: 'es'
    });
    let active = true;
    guideRepository.getLanguages().then((items) => { if (active) setLanguages(items); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  return (
    <>
      <PublicTopNav current={language} languages={languages} onLanguageSelect={setLanguage} />
      <main className="project-page" lang="es">
        <header className="project-hero">
          <img className="project-logo" src={publicPath('brand/logo-vive-utrera.png')} alt="" />
          <h1>Quiénes somos</h1>
          <p>Asociación Vive Utrera</p>
        </header>

        <section className="project-section about-copy" aria-labelledby="about-purpose">
          <h2 id="about-purpose">Para qué existe Vive Utrera</h2>
          <p>Impulsamos una guía audiovisual pública para acercar la historia y el patrimonio de Utrera a quienes viven aquí y a quienes nos visitan.</p>
          <p>Queremos que sea fácil conocer la ciudad, entender su historia y compartir las tradiciones que forman parte de su vida.</p>
        </section>

        <section className="project-section" aria-labelledby="about-activities">
          <h2 id="about-activities">Qué encontrarás en la guía</h2>
          <div className="card feature-strip">
            {activities.map(({ title, description, icon: Icon }) => (
              <article key={title}>
                <span className="feature-icon"><Icon size={34} aria-hidden="true" /></span>
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="project-section about-copy" aria-labelledby="about-use">
          <h2 id="about-use">Cómo usar la web</h2>
          <p>Elige tu idioma y abre una ficha desde las tarjetas de la guía. Podrás ver fotografías, consultar la ubicación y escuchar el audio cuando esté disponible. Si prefieres recorrer varios lugares en orden, elige una de las rutas.</p>
          <div className="about-actions">
            <ButtonLink to={guideStartPath}>Explorar la guía</ButtonLink>
            <ButtonLink to={`/rutas/${language}`} variant="secondary">Ver rutas</ButtonLink>
          </div>
        </section>

        <section className="supporter-callout" aria-labelledby="about-support">
          <div>
            <h2 id="about-support">Cómo colaborar</h2>
            <p>El apoyo de personas, entidades y empresas ayuda a mantener la web, mejorar los contenidos y preparar nuevas audioguías.</p>
          </div>
          <div className="about-actions">
            <ButtonLink to="/colaboradores" variant="secondary">Colaboradores</ButtonLink>
            <ButtonLink to="/donativos">Donativos</ButtonLink>
          </div>
        </section>
      </main>
      <PublicFooter />
    </>
  );
}
