import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft2, ArrowRight2 } from 'iconsax-react';

interface EventCarouselProps {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  /** Approximate min card width used for scroll step calculation. */
  itemWidth?: number;
  ariaLabel: string;
}

function getStep(container: HTMLDivElement, fallback: number): number {
  const first = container.firstElementChild as HTMLElement | null;
  const cardWidth = first?.getBoundingClientRect().width ?? fallback;
  // Scroll by roughly one visible card group, but at least one card.
  const visible = Math.max(1, Math.floor(container.clientWidth / Math.max(cardWidth, 1)));
  return Math.max(cardWidth, visible * cardWidth);
}

export function EventCarousel({
  title,
  description,
  action,
  children,
  itemWidth = 280,
  ariaLabel,
}: EventCarouselProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const labelId = useId();

  const sync = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setCanPrev(el.scrollLeft > 8);
    setCanNext(el.scrollLeft < max - 8);
  }, []);

  useEffect(() => {
    sync();
    const el = scrollerRef.current;
    if (!el) return;
    const onScroll = () => sync();
    el.addEventListener('scroll', onScroll, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => sync()) : null;
    ro?.observe(el);
    Array.from(el.children).forEach((child) => ro?.observe(child as Element));
    window.addEventListener('resize', sync);
    return () => {
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, [sync, children]);

  const scrollByStep = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = getStep(el, itemWidth);
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      scrollByStep(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      scrollByStep(-1);
    }
  };

  return (
    <section aria-labelledby={labelId} className="min-w-0">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id={labelId} className="min-w-0 truncate text-title font-extrabold text-textprimary">{title}</h2>
          {description && <p className="mt-1 text-caption text-textmuted">{description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {action}
          <div className="hidden items-center gap-2 tablet:flex">
            <button
              type="button"
              aria-label={`Scroll ${title} left`}
              onClick={() => scrollByStep(-1)}
              disabled={!canPrev}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-textprimary shadow-card transition-[background-color,border-color,color,transform,opacity] duration-150 hover:border-primary/30 hover:bg-primary-6 hover:text-primary active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border disabled:hover:bg-surface disabled:hover:text-textprimary"
            >
              <ArrowLeft2 size={18} />
            </button>
            <button
              type="button"
              aria-label={`Scroll ${title} right`}
              onClick={() => scrollByStep(1)}
              disabled={!canNext}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-textprimary shadow-card transition-[background-color,border-color,color,transform,opacity] duration-150 hover:border-primary/30 hover:bg-primary-6 hover:text-primary active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border disabled:hover:bg-surface disabled:hover:text-textprimary"
            >
              <ArrowRight2 size={18} />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollerRef}
        tabIndex={0}
        role="region"
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-4 pb-1 outline-none focus-visible:ring-2 focus-visible:ring-primary/30 tablet:-mx-1 tablet:px-1"
      >
        {children}
      </div>
    </section>
  );
}

export function CarouselItem({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`min-w-0 shrink-0 snap-start ${className}`}>
      {children}
    </div>
  );
}
