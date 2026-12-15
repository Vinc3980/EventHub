import { useState } from 'react';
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

/**
 * The media stage inside a feed post: video player, single image, or a
 * multi-image gallery with arrows, a counter and a full-screen lightbox.
 * Images keep their aspect ratio (`object-contain`, height-capped) so nothing
 * is cropped, and a failed image offers a retry instead of a blank box.
 */
export function PostMedia({ post, alt }: { post: Post; alt: string }) {
  const images = post.mediaUrls.length > 0
    ? post.mediaUrls
    : post.mediaUrl.length > 0
      ? [post.mediaUrl]
      : [];
  const [index, setIndex] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);

  if (post.isVideo) {
    return (
      <AppVideoPlayer
        src={post.mediaUrl}
        poster={seedVideoPoster(post.mediaUrl)}
        className="max-h-[78vh] w-full"
        autoPlayMuted
        fit="contain"
        loop
      />
    );
  }

  if (images.length === 0) return null;

  const safeIndex = Math.min(index, images.length - 1);
  const src = images[safeIndex];
  const failed = failedSrc === src;
  const total = images.length;

  function step(delta: number): void {
    setIndex((current) => (current + delta + total) % total);
  }

  return (
    <div className="relative flex w-full items-center justify-center">
      {failed ? (
        <div className="flex h-64 w-full flex-col items-center justify-center gap-2 bg-feedstage px-4 text-center">
          <GallerySlash size={26} className="text-feedmuted" />
          <p className="text-caption font-semibold text-feedtext">
            This image could not be loaded.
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
            key={`${src}-${attempt}`}
            className="animate-overlayfade block h-auto max-h-[78vh] w-full object-contain"
            src={src}
            alt={total > 1 ? `${alt} (${safeIndex + 1} of ${total})` : alt}
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setFailedSrc(src)}
          />
        </button>
      )}

      {total > 1 && !failed && (
        <>
          <button
            type="button"
            aria-label="Previous image"
            onClick={() => step(-1)}
            className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition-colors duration-200 hover:bg-black/70"
          >
            <ArrowLeft2 size={18} />
          </button>
          <button
            type="button"
            aria-label="Next image"
            onClick={() => step(1)}
            className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition-colors duration-200 hover:bg-black/70"
          >
            <ArrowRight2 size={18} />
          </button>
          <span
            aria-live="polite"
            className="pointer-events-none absolute bottom-2 left-2 rounded-pill bg-black/55 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white"
          >
            {safeIndex + 1} / {total}
          </span>
          <span className="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1">
            {images.map((url, dot) => (
              <span
                key={`${url}-${dot}`}
                className={`h-1.5 rounded-pill transition-all duration-200 ${
                  dot === safeIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/45'
                }`}
              />
            ))}
          </span>
        </>
      )}

      {viewerOpen && (
        <MediaLightbox
          images={images}
          index={safeIndex}
          alt={alt}
          onIndexChange={setIndex}
          onClose={() => setViewerOpen(false)}
        />
      )}
    </div>
  );
}
