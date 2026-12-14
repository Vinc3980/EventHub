import { useEffect, useState, type CSSProperties, type ReactNode, type SyntheticEvent } from 'react';
import { Event } from '../../models';
import { seedVideoPoster } from '../../lib/videoPoster';

interface CoverMediaProps {
  url: string;
  /** Optional fallback image URL(s) tried in order when `url` fails to load. */
  fallbackSrc?: string | string[];
  className?: string;
  alt?: string;
  style?: CSSProperties;
  /** Rendered when no image URL can be shown. */
  fallback?: ReactNode;
  /** Called when the media fails to load; default hides the element. */
  onError?: () => void;
}

function toList(value?: string | string[]): string[] {
  if (!value) return [];
  return (Array.isArray(value) ? value : [value]).map((v) => v.trim()).filter(Boolean);
}

/**
 * Event cover renderer: a muted looping <video> for video covers (including
 * data-URL uploads), an <img> for everything else. If the primary image fails,
 * it tries fallbackSrc candidates before rendering the final fallback node.
 */
export function CoverMedia({
  url,
  fallbackSrc,
  className,
  alt = '',
  style,
  fallback = null,
  onError,
}: CoverMediaProps) {
  const candidates = [url.trim(), ...toList(fallbackSrc)].filter(Boolean);
  const [index, setIndex] = useState(0);

  useEffect(() => { setIndex(0); }, [url, fallbackSrc]);

  const current = candidates[index];
  if (!current) return <>{fallback}</>;

  function handleError(event: SyntheticEvent<HTMLImageElement | HTMLVideoElement>) {
    if (index < candidates.length - 1) {
      setIndex((i) => i + 1);
      return;
    }
    if (onError) {
      onError();
      return;
    }
    event.currentTarget.style.visibility = 'hidden';
  }

  if (Event.isVideo(current)) {
    return (
      <video
        src={current}
        poster={seedVideoPoster(current)}
        aria-label={alt === '' ? 'Event cover video' : alt}
        muted
        loop
        playsInline
        autoPlay
        preload="metadata"
        className={className}
        style={style}
        onError={handleError}
      />
    );
  }
  return (
    <img
      src={current}
      alt={alt}
      loading="lazy"
      className={className}
      style={style}
      onError={handleError}
    />
  );
}
