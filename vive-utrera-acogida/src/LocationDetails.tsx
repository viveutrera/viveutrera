import { MapPin, Phone } from 'lucide-react';
import type { Location, LocationTranslation } from './content';

interface Props {
  location: Location & { translation: LocationTranslation; language: string };
  t: (key: string) => string;
}

function webAddress(value: string | null | undefined) {
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch {
    // Keep malformed links out of the public page.
  }
}

export function LocationDetails({ location, t }: Props) {
  const { additionalInfo, directions } = location.translation;
  const { address, latitude, longitude, phone, schedule } = location;
  const website = webAddress(location.website);
  const number = phone?.replace(/[^+\d]/g, '');
  const call = number && /^\+?\d+$/.test(number) ? `tel:${number}` : undefined;
  const map = latitude != null && longitude != null
    ? new URL('https://www.google.com/maps/search/?' + new URLSearchParams({
      api: '1', query: [latitude, longitude].join(','),
    })).href
    : undefined;

  if (!address && !schedule && !call && !website && !map && !directions && !additionalInfo) {
    return null;
  }

  return (
    <section className="location-details">
      {map && <h2><a className="detail-link" href={map}>
        <MapPin size={23} aria-hidden="true" />{t('location.map')}
      </a></h2>}
      {(address || schedule) && (
        <dl>
          {address && <div><dt>{t('location.address')}</dt><dd>{address}</dd></div>}
          {schedule && <div><dt>{t('location.schedule')}</dt><dd>{schedule}</dd></div>}
        </dl>
      )}
      {(call || website) && (
        <ul className="detail-links">
          {call && <li><a className="detail-link" href={call} aria-label={t('location.phone') + ' ' + phone}>
            <Phone size={19} aria-hidden="true" />{phone}
          </a></li>}
          {website && <li><a href={website}>{t('location.website')}</a></li>}
        </ul>
      )}
      {directions && <div><h3>{t('location.directions')}</h3><p lang={location.language}>{directions}</p></div>}
      {additionalInfo && <div><h3>{t('location.additional')}</h3><p lang={location.language}>{additionalInfo}</p></div>}
    </section>
  );
}
