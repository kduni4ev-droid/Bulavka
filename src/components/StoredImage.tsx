import { useEffect, useState } from 'react';
import { loadImageFromStore } from '../services/pdfStore';

interface StoredImageProps {
  photoStorageId?: string;
  fallbackDataUrl?: string;
  alt: string;
  className?: string;
}

export function StoredImage({
  photoStorageId,
  fallbackDataUrl,
  alt,
  className,
}: StoredImageProps) {
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!photoStorageId) return;
    let cancelled = false;
    loadImageFromStore(photoStorageId)
      .then((url) => {
        if (!cancelled && url) setLoadedUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [photoStorageId]);

  const src = loadedUrl || fallbackDataUrl;
  if (!src) return null;

  return <img src={src} alt={alt} loading="lazy" className={className} />;
}
