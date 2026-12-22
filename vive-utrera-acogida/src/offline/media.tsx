import { useMediaSource } from './useMediaSource';

export function GuideImage({ path, offline, className }: { path: string; offline: boolean; className: string }) {
  const source = useMediaSource(path, offline);
  return source ? <img src={source} className={className} alt="" loading="lazy" /> : null;
}
