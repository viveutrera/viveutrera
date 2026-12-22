import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Location } from './content';

type Coordinates = { latitude: number; longitude: number };
type PositionState = { kind: 'loading' } | { kind: 'ready'; coordinates: Coordinates } |
  { kind: 'error'; message: 'nearby.denied' | 'nearby.unavailable' | 'nearby.unsupported' };

function hasCoordinates<T extends Location>(location: T): location is T & Coordinates {
  const { latitude, longitude } = location;
  return typeof latitude === 'number' && Math.abs(latitude) <= 90 &&
    typeof longitude === 'number' && Math.abs(longitude) <= 180;
}

function distanceScore(origin: Coordinates, target: Coordinates) {
  const radians = Math.PI / 180;
  const latitude = Math.sin((target.latitude - origin.latitude) * radians / 2);
  const longitude = Math.sin((target.longitude - origin.longitude) * radians / 2);
  // The haversine score has the same ordering as the great-circle distance.
  return latitude ** 2 + Math.cos(origin.latitude * radians) * Math.cos(target.latitude * radians) * longitude ** 2;
}

export function NearbyLocations<T extends Location>({ locations, categoryName, t, children }: {
  locations: T[];
  categoryName?: string;
  t: (key: string) => string;
  children: (locations: T[]) => ReactNode;
}) {
  const [position, setPosition] = useState<PositionState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const candidates = locations.filter(hasCoordinates);
  const canSearch = candidates.length > 0;

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    if (!canSearch) return;
    if (!navigator.geolocation) {
      setPosition({ kind: 'error', message: 'nearby.unsupported' });
      return;
    }

    let cancelled = false;
    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          if (!cancelled) setPosition({ kind: 'ready', coordinates: coords });
        },
        ({ code }) => {
          if (!cancelled) setPosition({ kind: 'error', message: code === 1 ? 'nearby.denied' : 'nearby.unavailable' });
        },
        { timeout: 10000 },
      );
    } catch {
      setPosition({ kind: 'error', message: 'nearby.unavailable' });
    }
    return () => { cancelled = true; };
  }, [canSearch, attempt]);

  const nearest = position.kind === 'ready'
    ? candidates.map((location) => ({ location, score: distanceScore(position.coordinates, location) }))
      .sort((a, b) => a.score - b.score).slice(0, 4).map(({ location }) => location)
    : [];

  return (
    <section className="nearby">
      <h1 ref={heading} tabIndex={-1}>{t('nearby.title')}</h1>
      {categoryName && <p>{categoryName}</p>}
      {!canSearch ? <p role="status">{t('nearby.none')}</p>
        : position.kind === 'loading' ? <p role="status">{t('nearby.locating')}</p>
        : position.kind === 'error' ? (
          <div className="nearby-feedback">
            <p role="alert">{t(position.message)}</p>
            {position.message !== 'nearby.unsupported' && (
              <button className="button" type="button" onClick={() => {
                setPosition({ kind: 'loading' });
                setAttempt((value) => value + 1);
              }}>{t('nearby.retry')}</button>
            )}
          </div>
        ) : children(nearest)}
    </section>
  );
}
