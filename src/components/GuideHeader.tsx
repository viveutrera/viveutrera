import { Link } from 'react-router-dom';
import { mediaUrl } from '../lib/media';

interface GuideHeaderProps {
  title: string;
  description: string;
  imageKey?: string;
  isLanding?: boolean;
}

export function GuideHeader({ title, description, imageKey, isLanding = false }: GuideHeaderProps) {
  const Heading = isLanding ? 'h2' : 'h1';

  return (
    <header className="guide-header">
      {!isLanding ? (
        <Link to="/preview" className="guide-brand-link" aria-label="Vive Utrera">
          <span>VIVE</span>
          <span>UTRERA</span>
        </Link>
      ) : null}
      {imageKey ? <img className="guide-cover" src={mediaUrl(imageKey)} alt="" /> : null}
      <Heading>{title}</Heading>
      {description ? <p>{description}</p> : null}
    </header>
  );
}
