import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft2,
  ArrowRight2,
  CloseSquare,
  DocumentDownload,
  SearchZoomIn,
  SearchZoomOut,
} from 'iconsax-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';

export interface MediaLightboxProps {
  images: string[];
  index: number;
  alt?: string;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  /** Optional download handler for the current image (chat attachments). */
  onDownload?: () => void;
  downloadLabel?: string;
}

/**
 * Full-screen image viewer for feed media. Shows one image at a time on a dark
 * stage, keeps the aspect ratio (`object-contain`), supports zoom, and steps
 * through a gallery with buttons or the arrow keys. Escape closes.
 */
export function MediaLightbox({
  images,
  index,
  alt = '',
  onIndexChange,
  onClose,
  onDownload,
  downloadLabel = 'Download image',
}: MediaLightboxProps) {
  const total = images.length;
  const safeIndex = total === 0 ? 0 : Math.min(Math.max(index, 0), total - 1);
  const src = images[safeIndex] ?? '';
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [zoomed, setZoomed] = useState(false);

  useFocusTrap(dialogRef, { initialFocusRef: closeRef });

  useEffect(() => {
    setZoomed(false);
  }, [safeIndex]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowLeft' && total > 1) {
        onIndexChange((safeIndex - 1 + total) % total);
      } else if (event.key === 'ArrowRight' && total > 1) {
        onIndexChange((safeIndex + 1) % total);
      }
    }
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [safeIndex, total, onClose, onIndexChange]);

  if (total === 0) return null;

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
      className="motion-overlay-fade fixed inset-0 z-[80] flex flex-col bg-black/95"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2">
        <span className="text-caption font-semibold tabular-nums text-white/80">
          {total > 1 ? `${safeIndex + 1} / ${total}` : 'Image'}
        </span>
        <div className="flex items-center gap-1">
          {onDownload && (
            <button
              type="button"
              aria-label={downloadLabel}
              title={downloadLabel}
              onClick={onDownload}
              className="flex h-9 w-9 items-center justify-center rounded-full text-white/90 transition-colors duration-200 hover:bg-white/15 hover:text-white"
            >
              <DocumentDownload size={19} />
            </button>
          )}
          <button
            type="button"
            aria-label={zoomed ? 'Zoom out' : 'Zoom in'}
            aria-pressed={zoomed}
            onClick={() => setZoomed((value) => !value)}
            className="flex h-9 w-9 items-center justify-center rounded-full text-white/90 transition-colors duration-200 hover:bg-white/15 hover:text-white"
          >
            {zoomed ? <SearchZoomOut size={19} /> : <SearchZoomIn size={19} />}
          </button>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close image viewer"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-white/90 transition-colors duration-200 hover:bg-white/15 hover:text-white"
          >
            <CloseSquare size={20} />
          </button>
        </div>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-2"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <img
          key={src}
          src={src}
          alt={alt}
          draggable={false}
          onClick={() => setZoomed((value) => !value)}
          className={`animate-overlayfade max-h-full max-w-full object-contain transition-transform duration-200 ${
            zoomed ? 'scale-150 cursor-zoom-out' : 'scale-100 cursor-zoom-in'
          }`}
        />

        {total > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous image"
              onClick={() => onIndexChange((safeIndex - 1 + total) % total)}
              className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition-colors duration-200 hover:bg-black/70"
            >
              <ArrowLeft2 size={20} />
            </button>
            <button
              type="button"
              aria-label="Next image"
              onClick={() => onIndexChange((safeIndex + 1) % total)}
              className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white transition-colors duration-200 hover:bg-black/70"
            >
              <ArrowRight2 size={20} />
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
