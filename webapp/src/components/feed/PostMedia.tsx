import { useMemo, useState } from 'react';
import {
  ArrowLeft2,
  ArrowRight2,
  GallerySlash,
  Refresh,
} from 'iconsax-react';
import { AppVideoPlayer } from '../media/AppVideoPlayer';
import { MediaLightbox } from '../media/MediaLightbox';
import { Post } from '../../models';
import { seedVideoPoster } from '../../lib/videoPoster';

type MediaItem = { url: string; kind: 'image' | 'video' };

/**
 * The media stage inside a feed post: video player, single image, or a
 * multi-image/mixed gallery with arrows, a counter and a full-screen lightbox.
 * Images keep their aspect ratio (`object-contain`, height-capped) so nothing
 * is cropped. Videos use the app player and do not autoplay with sound.
 */
export function PostMedia({ post, alt }: { post: Post; alt: string }) {
  const items = useMemo<MediaItem[]>(() => {
    if (Array.isArray(post.mediaItems) && post.mediaItems.length > 0) {
      return post.mediaItems
        .filter((item) => item && typeof item.url === 'string' && item.url.length > 0)
        .map((item) => ({ url: item.url, kind: item.kind === 'video' ? 'video' : 'image' }));
    }
    const urls = post.mediaUrls.length > 0 ? post.mediaUrls : post.mediaUrl ? [post.mediaUrl] : [];
    return urls.map((url) => ({ url, kind: post.isVideo ? 'video' : 'image' as const }));
  }, [post.mediaItems, post.mediaUrls, post.mediaUrl, post.isVideo]);

  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);

  if (items.length === 0) return null;

  const safeIndex = Math.min(index, items.length - 1);
  const current = items[safeIndex];
  const failed = failedSrc === current.url;
  const total = items.length;
  const imageItems = items.filter((i) => i.kind === 'image');
  const imageUrls = imageItems.map((i) => i.url);
  const currentImageIndex = current.kind === 'image' ? Math.max(0, imageUrls.indexOf(current.url)) : 0;

  function step(delta: number): void {
    setIndex((cur) => (cur + delta + total) % total);
  }

  return (
    <div className="relative flex w-full items-center justify-center bg-feedstage">
      {failed ? (
        <div className="flex h-64 w-full flex-col items-center justify-center gap-2 bg-feedstage px-4 text-center">
          <GallerySlash size={26} className="text-feedmuted" />
          <p className="text-caption font-semibold text-feedtext">
            This media could not be loaded.
          </p>
          <button
            type="button"
            onClick={() => {
              setFailedSrc(null);
              setAttempt((value) => value + 1);
            }}
            className="inline-flex items-center gap-1.5 rounded-pill border border-feedborder px-3 py-1.5 text-caption font-bold text-feedtext transition-colors duration-200 hover:border-brandviolet hover:text-brandviolet"
          >
            <Refresh size={14} />
            Retry
          </button>
        </div>
      ) : current.kind === 'video' ? (
        <div className="w-full">
          <AppVideoPlayer
            key={`${current.url}-${attempt}`}
            src={current.url}
            poster={seedVideoPoster(current.url)}
            className="max-h-[78vh] w-full"
            autoPlayMuted={total === 1}
            fit="contain"
            loop={total === 1}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setViewerOpen(true)}
          aria-label={
            total > 1
              ? `Open image ${safeIndex + 1} of ${total}`
              : 'Open image in full screen'
          }
          className="block w-full cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brandviolet"
        >
          <img
            key={`${current.url}-${attempt}`}
            className="animate-overlayfade block h-auto max-h-[78vh] w-full object-contain"
            src={current.url}
            alt={total > 1 ? `${alt} (${safeIndex + 1} of ${total})` : alt}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setFailedSrc(current.url)}
          />
        </button>
      )}

      {total > 1 && !failed && (
        <>
          <button
            type="button"
            aria-label="Previous media"
            onClick={() => step(-1)}
            className="absolute left-2 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition-colors duration-200 hover:bg-black/70"
          >
            <ArrowLeft2 size={18} />
          </button>
          <button
            type="button"
            aria-label="Next media"
            onClick={() => step(1)}
            className="absolute right-2 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition-colors duration-200 hover:bg-black/70"
          >
            <ArrowRight2 size={18} />
          </button>
          <span
            aria-live="polite"
            className="pointer-events-none absolute bottom-2 left-2 z-10 rounded-pill bg-black/55 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white"
          >
            {safeIndex + 1} / {total}
          </span>
          <span className="pointer-events-none absolute bottom-2 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1">
            {items.map((item, dot) => (
              <span
                key={`${item.url}-${dot}`}
                className={`h-1.5 rounded-pill transition-all duration-200 ${
                  dot === safeIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/45'
                }`}
              />
            ))}
          </span>
        </>
      )}

      {viewerOpen && imageUrls.length > 0 && (
        <MediaLightbox
          images={imageUrls}
          index={Math.min(currentImageIndex, imageUrls.length - 1)}
          alt={alt}
          onIndexChange={(nextImageIndex) => {
            const url = imageUrls[nextImageIndex];
            const next = items.findIndex((item) => item.kind === 'image' && item.url === url);
            if (next >= 0) setIndex(next);
          }}
          onClose={() => setViewerOpen(false)}
        />
      )}
    </div>
  );
}
