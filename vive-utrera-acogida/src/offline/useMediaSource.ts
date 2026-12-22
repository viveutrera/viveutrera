import { useEffect, useState } from 'react';
import { checksum, mediaPath } from './model';
import { readAsset } from './store';

export function useMediaSource(path?: string | null, offline = false) {
  const [resolved, setResolved] = useState<{ path: string; url: string }>();
  useEffect(() => {
    if (!path || !offline) return;
    const resource = path;
    let active = true;
    let objectUrl: string | undefined;
    async function load() {
      const asset = await readAsset(mediaPath(resource));
      if (asset && asset.blob.size === asset.bytes && await checksum(await asset.blob.arrayBuffer()) === asset.hash && active) {
        objectUrl = URL.createObjectURL(asset.blob);
        setResolved({ path: resource, url: objectUrl });
      }
    }
    void load().catch(() => undefined);
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [path, offline]);

  if (!path) return undefined;
  if (!offline) return new URL(path, window.location.origin + import.meta.env.BASE_URL).href;
  return resolved?.path === path ? resolved.url : undefined;
}
