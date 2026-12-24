/**
 * HeroCarousel — event photography carousel for the public landing hero.
 *
 * Supports two presentations from the same state machine:
 *  - `panel` (default): a standalone visual card with a fixed aspect ratio,
 *    captions and arrows on the sides;
 *  - `background`: fills a positioned parent as the hero backdrop, hiding
 *    captions and docking the indicators bottom-center and the playback
 *    controls bottom-right so the foreground hero content stays clear. A
 *    `scrim` slot lets the hero layer a contrast overlay between the
 *    photographs and the controls.
 *
 * Behaviour in both modes:
 *  - crossfades between slides (700ms opacity) with a slow 8s Ken Burns zoom
 *    (transform only), advancing every 3 seconds;
 *  - pauses while touched, keyboard-focused, or explicitly paused; the panel
 *    variant also pauses while hovered. The background hero keeps advancing
 *    even with the mouse resting over the photo, and pointer clicks or touch
 *    never leave it stuck paused;
 *  - supports arrows, dots, keyboard arrows and touch swiping;
 *  - honours `prefers-reduced-motion` by disabling auto-advance and zoom;
 *  - eager-loads the first image and lazy-loads the rest.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft2, ArrowRight2, Pause, Play } from 'iconsax-react';
import { assetUrl } from '../../lib/asset';
import { usePrefersReducedMotion } from '../../hooks/useBreakpoint';

export interface HeroSlide {
  /** Public asset path, e.g. `/seed/images/wedding-ceremony-confetti.webp`. */
  src: string;
  alt: string;
  /** Short label shown over the photograph (panel variant only). */
  caption?: string;
  /** Small uppercase kicker above the caption (panel variant only). */
  eyebrow?: string;
  /**
   * CSS object-position used to keep faces and subjects in frame when
   * cropping. The landing hero biases this to the right, away from the text.
   */
  objectPosition?: string;
}

interface HeroCarouselProps {
  slides: HeroSlide[];
  /** Auto-advance delay. Defaults to 3s, paired with the 700ms crossfade. */
  intervalMs?: number;
  ariaLabel?: string;
  className?: string;
  /** `background` stretches to fill the parent and docks controls at the bottom. */
  variant?: 'panel' | 'background';
  /** Contrast overlay rendered above the slides but below the controls. */
  scrim?: ReactNode;
  /** Optional slot rendered above the photograph (e.g. a badge). */
  children?: ReactNode;
}

const SWIPE_THRESHOLD = 40;

export function HeroCarousel({
  slides,
  intervalMs = 3000,
  ariaLabel = 'Event images',
  className = '',
  variant = 'panel',
  scrim,
  children,
}: HeroCarouselProps) {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const reduced = usePrefersReducedMotion();
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const pointerDownRef = useRef(false);
  const pointerResetTimer = useRef<number | null>(null);
  const count = slides.length;
  const background = variant === 'background';

  const goTo = useCallback(
    (next: number) => {
      if (count === 0) return;
      setIndex(((next % count) + count) % count);
    },
    [count],
  );

  const goNext = useCallback(() => goTo(index + 1), [goTo, index]);
  const goPrev = useCallback(() => goTo(index - 1), [goTo, index]);

  // Auto-advance, paused by any active interaction or reduced-motion preference.
  useEffect(() => {
    if (reduced || userPaused || hovered || focused || touching || count <= 1) return;
    const id = window.setTimeout(() => {
      setIndex((current) => (current + 1) % count);
    }, intervalMs);
    return () => window.clearTimeout(id);
  }, [reduced, userPaused, hovered, focused, touching, count, intervalMs, index]);

  useEffect(
    () => () => {
      if (pointerResetTimer.current !== null) window.clearTimeout(pointerResetTimer.current);
    },
    [],
  );

  // Pointer-driven focus (clicking a control) must not count as an active
  // pause, otherwise auto-advance stays frozen until the user clicks away.
  const onPointerDownCapture = (event: React.PointerEvent<HTMLDivElement>) => {
    pointerDownRef.current = true;
    setFocused(false);
    if (event.pointerType === 'touch') setHovered(false);
    if (pointerResetTimer.current !== null) window.clearTimeout(pointerResetTimer.current);
    pointerResetTimer.current = window.setTimeout(() => {
      pointerDownRef.current = false;
      pointerResetTimer.current = null;
    }, 0);
  };

  const onPointerUpCapture = () => {
    pointerDownRef.current = false;
  };

  const onPointerEnter = (event: React.PointerEvent<HTMLDivElement>) => {
    // Touch and pen taps emit synthetic hover; only real mouse hover pauses,
    // and the full-bleed hero backdrop intentionally ignores hover so a
    // resting cursor can't freeze auto-advance.
    if (!background && event.pointerType === 'mouse') setHovered(true);
  };

  const onPointerLeave = () => setHovered(false);

  const onFocusCapture = (event: React.FocusEvent<HTMLDivElement>) => {
    if (pointerDownRef.current) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    try {
      // Only keyboard-style focus pauses; focus from clicks or touch
      // compatibility mouse events must never freeze auto-advance.
      if (target.matches(':focus-visible')) setFocused(true);
    } catch {
      // Older engines without :focus-visible skip focus pause entirely.
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goNext();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goPrev();
    }
  };

  const onTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (!touch) return;
    touchStart.current = { x: touch.clientX, y: touch.clientY };
    setTouching(true);
  };

  const onTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStart.current;
    touchStart.current = null;
    setTouching(false);
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < SWIPE_THRESHOLD || Math.abs(dx) <= Math.abs(dy)) return;
    if (dx < 0) goNext();
    else goPrev();
  };

  const onTouchCancel = () => {
    touchStart.current = null;
    setTouching(false);
  };

  const paused = reduced || userPaused || hovered || focused || touching;
  const active = slides[index];

  const renderIndicators = (onLight: boolean) => (
    <div className={background ? 'flex items-center gap-0.5 tablet:gap-1' : 'flex items-center gap-1.5'}>
      {slides.map((slide, slideIndex) => {
        const isActive = slideIndex === index;
        return (
          <button
            key={`dot-${slide.src}-${slideIndex}`}
            type="button"
            aria-label={`Show image ${slideIndex + 1}: ${slide.caption ?? slide.alt}`}
            aria-current={isActive ? 'true' : undefined}
            onClick={() => goTo(slideIndex)}
            className={`h-1.5 rounded-full transition-opacity duration-200 focus:outline-none focus-visible:ring-2 motion-reduce:transition-none ${
              background
                ? isActive
                  ? 'w-4 bg-brandviolet focus-visible:ring-white'
                  : 'w-1.5 bg-white/70 hover:bg-white focus-visible:ring-white'
                : onLight
                  ? `focus-visible:ring-primary ${
                      isActive ? 'w-6 bg-primary' : 'w-1.5 bg-primary/25 hover:bg-primary/50'
                    }`
                  : `focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black/40 ${
                      isActive ? 'w-6 bg-white' : 'w-1.5 bg-white/55 hover:bg-white/90'
                    }`
            }`}
          />
        );
      })}
    </div>
  );

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onPointerDownCapture={onPointerDownCapture}
      onPointerUpCapture={onPointerUpCapture}
      onPointerCancelCapture={onPointerUpCapture}
      onFocusCapture={onFocusCapture}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchCancel}
      className={`group relative isolate w-full overflow-hidden bg-neutralbg outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 ${
        background
          ? 'h-full'
          : 'aspect-[16/10] tablet:aspect-[16/11] desktop:aspect-[4/3]'
      } ${className}`}
    >
      {children}

      {slides.map((slide, slideIndex) => {
        const isActive = slideIndex === index;
        return (
          <div
            key={`${slide.src}-${slideIndex}`}
            role="group"
            aria-roledescription="slide"
            aria-label={`${slideIndex + 1} of ${count}`}
            aria-hidden={isActive ? undefined : true}
            className={`absolute inset-0 transition-opacity duration-700 ease-out motion-reduce:transition-none ${
              isActive ? 'z-10 opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            <img
              src={assetUrl(slide.src)}
              alt={isActive ? slide.alt : ''}
              loading={slideIndex === 0 ? 'eager' : 'lazy'}
              decoding="async"
              draggable={false}
              className={`h-full w-full select-none object-cover ${
                isActive && !reduced ? 'eh-hero-kenburns' : ''
              }`}
              style={{ objectPosition: slide.objectPosition ?? 'center' }}
            />
            {!background && (
              <div
                className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(18,12,32,0.82)_0%,rgba(18,12,32,0.28)_42%,rgba(18,12,32,0)_68%)]"
                aria-hidden="true"
              />
            )}
            {!background && (slide.caption || slide.eyebrow) && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-5 pb-5 pr-24 text-white tablet:px-6 tablet:pb-6">
                {slide.eyebrow && (
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/80">
                    {slide.eyebrow}
                  </p>
                )}
                {slide.caption && (
                  <p className="mt-1 text-[17px] font-extrabold leading-snug drop-shadow-sm tablet:text-[19px]">
                    {slide.caption}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}

      {background && scrim && (
        <div className="pointer-events-none absolute inset-0 z-[15]">{scrim}</div>
      )}

      {background ? (
        count > 1 && (
          <>
            {/* Indicators: bottom-center on a dark translucent pill so they
                stay legible on any photograph. */}
            <div className="absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center rounded-pill bg-[rgba(20,10,40,0.38)] px-1 py-1.5 shadow-card tablet:px-1.5">
              {renderIndicators(false)}
            </div>

            {/* Playback controls: bottom-right, 24px from the edges with a
                12px gap between buttons. Sized down on phones so the group
                clears the centered indicators by at least 16px. */}
            <div className="absolute bottom-6 right-6 z-20 flex items-center gap-3">
              <button
                type="button"
                aria-label="Previous event image"
                onClick={goPrev}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/70 bg-surface text-textprimary shadow-card transition-[transform,opacity] duration-150 hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-95 tablet:h-9 tablet:w-9 desktop:h-10 desktop:w-10"
              >
                <ArrowLeft2 size={16} />
              </button>
              <button
                type="button"
                aria-label="Next event image"
                onClick={goNext}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/70 bg-surface text-textprimary shadow-card transition-[transform,opacity] duration-150 hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-95 tablet:h-9 tablet:w-9 desktop:h-10 desktop:w-10"
              >
                <ArrowRight2 size={16} />
              </button>
              {!reduced && (
                <button
                  type="button"
                  aria-label={
                    userPaused ? 'Play automatic slideshow' : 'Pause automatic slideshow'
                  }
                  aria-pressed={userPaused}
                  onClick={() => setUserPaused((value) => !value)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/70 bg-surface text-textprimary shadow-card transition-[transform,opacity] duration-150 hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-95 tablet:h-9 tablet:w-9 desktop:h-10 desktop:w-10"
                >
                  {userPaused ? (
                    <Play size={14} variant="Bold" />
                  ) : (
                    <Pause size={14} variant="Bold" />
                  )}
                </button>
              )}
            </div>
          </>
        )
      ) : (
        <>
          {/* Arrows -------------------------------------------------------- */}
          {count > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous event image"
                onClick={goPrev}
                className="absolute left-3 top-1/2 z-20 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/40 bg-black/25 text-white backdrop-blur-sm transition-[background-color,transform] duration-150 hover:bg-black/45 focus:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-95 tablet:left-4"
              >
                <ArrowLeft2 size={18} />
              </button>
              <button
                type="button"
                aria-label="Next event image"
                onClick={goNext}
                className="absolute right-3 top-1/2 z-20 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/40 bg-black/25 text-white backdrop-blur-sm transition-[background-color,transform] duration-150 hover:bg-black/45 focus:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-95 tablet:right-4"
              >
                <ArrowRight2 size={18} />
              </button>
            </>
          )}

          {/* Auto-play toggle (hidden when motion is reduced) -------------- */}
          {count > 1 && !reduced && (
            <button
              type="button"
              aria-label={userPaused ? 'Play automatic slideshow' : 'Pause automatic slideshow'}
              aria-pressed={userPaused}
              onClick={() => setUserPaused((value) => !value)}
              className="absolute right-3 top-3 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/40 bg-black/25 text-white backdrop-blur-sm transition-colors duration-150 hover:bg-black/45 focus:outline-none focus-visible:ring-2 focus-visible:ring-white tablet:right-4 tablet:top-4"
            >
              {userPaused ? (
                <Play size={14} variant="Bold" />
              ) : (
                <Pause size={14} variant="Bold" />
              )}
            </button>
          )}

          {/* Indicators ---------------------------------------------------- */}
          {count > 1 && (
            <div className="absolute bottom-5 right-5 z-20 flex items-center gap-1.5 tablet:bottom-6 tablet:right-6">
              {renderIndicators(false)}
            </div>
          )}
        </>
      )}

      {/* Screen-reader status: polite only when the carousel is paused. --- */}
      <p
        className="sr-only"
        aria-live={paused ? 'polite' : 'off'}
        aria-atomic="true"
      >
        {active ? `Image ${index + 1} of ${count}: ${active.caption ?? active.alt}` : ''}
      </p>
    </div>
  );
}
