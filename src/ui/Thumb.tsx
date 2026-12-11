import { useEffect, useState } from 'react';
import { db } from '../db/schema';

/** Renders a stored photo (thumbnail by default) as a background image. */
export function usePhotoUrl(photoId?: number, full = false): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let u: string | undefined;
    let alive = true;
    if (photoId) {
      db.photos.get(photoId).then((p) => {
        if (!p || !alive) return;
        u = URL.createObjectURL(full ? p.full : p.thumb);
        setUrl(u);
      });
    } else setUrl(undefined);
    return () => { alive = false; if (u) URL.revokeObjectURL(u); };
  }, [photoId, full]);
  return url;
}
