import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CloseSquare, DocumentDownload } from 'iconsax-react';
import { MediaLightbox } from '../media/MediaLightbox';
import { useFocusTrap } from '../../hooks/useFocusTrap';

/** Chat image lightbox — reuses the feed MediaLightbox with optional download. */
export function ChatImageLightbox({
  images,
  index,
  names,
  onIndexChange,
  onClose,
  onDownload,
}: {
  images: string[];
  index: number;
  names?: string[];
  onIndexChange: (index: number) => void;
  onClose: () => void;
  onDownload?: (index: number) => void;
}) {
  const safeIndex = images.length === 0 ? 0 : Math.min(Math.max(index, 0), images.length - 1);
  const name = names?.[safeIndex] ?? 'image';
  return (
    <MediaLightbox
      images={images}
      index={safeIndex}
      alt={name}
      onIndexChange={onIndexChange}
      onClose={onClose}
      onDownload={onDownload ? () => onDownload(safeIndex) : undefined}
      downloadLabel={`Download ${name}`}
    />
  );
}

/**
 * Larger in-chat video stage. Never autoplays — playback starts only when the
 * user presses play, and audio follows the native controls.
 */
export function ChatVideoModal({
  open,
  src,
  title = 'Video',
  onClose,
  onDownload,
}: {
  open: boolean;
  src: string;
  title?: string;
  onClose: () => void;
  onDownload?: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(dialogRef, { active: open, initialFocusRef: closeRef });

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Video viewer: ${title}`}
      className="motion-overlay-fade fixed inset-0 z-[80] flex flex-col bg-black/95"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2">
        <span className="min-w-0 truncate text-caption font-semibold text-white/85">{title}</span>
        <div className="flex shrink-0 items-center gap-1">
          {onDownload && (
            <button
              type="button"
              aria-label={`Download ${title}`}
              title="Download video"
              onClick={onDownload}
              className="flex h-9 w-9 items-center justify-center rounded-full text-white/90 transition-colors duration-200 hover:bg-white/15 hover:text-white"
            >
              <DocumentDownload size={19} />
            </button>
          )}
          <button
            ref={closeRef}
            type="button"
            aria-label="Close video viewer"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-white/90 transition-colors duration-200 hover:bg-white/15 hover:text-white"
          >
            <CloseSquare size={20} />
          </button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-2 tablet:p-6">
        <video
          key={src}
          src={src}
          controls
          playsInline
          preload="metadata"
          className="max-h-full max-w-full rounded-md bg-black"
          style={{ maxHeight: 'calc(100dvh - 96px)' }}
        />
      </div>
    </div>,
    document.body,
  );
}
