import { memo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Calendar1, Location } from 'iconsax-react';
import { Event } from '../../models';
import { formatDateCard, formatCurrency } from '../../lib/format';
import { COLORS } from '../../theme/tokens';
import { categoryGradient, coverCandidatesForCategory, resolveEventCover } from '../../lib/eventImagery';
import { FeaturedBadge, PriceTag, StatusTag } from './Display';
import { CoverMedia as MediaCover } from './CoverMedia';

/** Reserved accent use #2 — the filled save (heart/bookmark). */
export function SaveButton({
  saved,
  onClick,
  size = 18,
  className = '',
}: {
  saved: boolean;
  onClick: (e: React.MouseEvent) => void;
  size?: number;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={saved ? 'Remove from saved' : 'Save event'}
      aria-pressed={saved}
      onClick={onClick}
      className={`flex h-9 w-9 items-center justify-center rounded-full bg-surface/92 shadow-sm backdrop-blur transition-transform duration-200 hover:scale-105 ${className}`}
    >
      <Bookmark
        size={size}
        variant={saved ? 'Bold' : 'Linear'}
        color={saved ? COLORS.accent : COLORS.textPrimary}
      />
    </button>
  );
}

function CategoryChip({ category, dark = false }: { category: string; dark?: boolean }) {
  return (
    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] backdrop-blur ${dark ? 'bg-black/28 text-white' : 'bg-surface/92 text-textprimary'}`}>
      {category}
    </span>
  );
}

function EventImage({
  ev,
  className,
}: {
  ev: Event;
  className: string;
}) {
  const src = resolveEventCover(ev);
  const fallbacks = ev.coverImageUrl?.trim() ? coverCandidatesForCategory(ev.category) : coverCandidatesForCategory(ev.category).slice(1);
  return (
    <MediaCover
      url={src}
      fallbackSrc={fallbacks}
      className={className}
      alt={ev.title}
      fallback={
        <div
          className={className}
          style={{ backgroundImage: categoryGradient(ev.category) }}
          aria-hidden="true"
        />
      }
    />
  );
}

interface CardBase {
  ev: Event;
  saved: boolean;
  onSave: () => void;
}

/**
 * Feed/featured card — immersive image with overlaid details.
 */
export const EventFeedCard = memo(function EventFeedCard({ ev, saved, onSave, href }: CardBase & { href: string }) {
  return (
    <article className="group relative overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
      <Link to={href} className="block focus-visible:outline-offset-4">
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-neutralbg">
          <EventImage ev={ev} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/72 via-black/18 to-black/5" />
          <div className="absolute left-4 top-4 flex items-center gap-2">
            <CategoryChip category={ev.category} dark />
            {ev.isCurrentlyFeatured && <FeaturedBadge />}
          </div>
          <div className="absolute inset-x-4 bottom-4 min-w-0">
            <h3 className="line-clamp-2 text-[20px] font-extrabold leading-tight tracking-tight text-white">{ev.title}</h3>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-white/86">
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <Calendar1 size={13} />
                <span className="truncate">{formatDateCard(ev.date)}</span>
              </span>
              <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                <Location size={13} />
                <span className="truncate">{ev.venue}</span>
              </span>
            </div>
            <div className="mt-2.5">
              <PriceTag amount={ev.cheapestPrice} original={ev.cheapestOriginalPrice} free={ev.isFree} className="[&>span:first-child]:text-white [&_span]:!text-white" />
            </div>
          </div>
        </div>
      </Link>
      <div className="absolute right-4 top-4">
        <SaveButton saved={saved} onClick={(e) => { e.preventDefault(); onSave(); }} />
      </div>
    </article>
  );
});

/**
 * Standard event card — image top, details below.
 */
export const EventCard = memo(function EventCard({
  ev,
  saved,
  onSave,
  href,
  footer,
  compact,
}: CardBase & { href: string; footer?: ReactNode; compact?: boolean }) {
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-[18px] border border-border bg-surface shadow-card transition-[box-shadow,transform] duration-200 hover:-translate-y-[1px] hover:shadow-popover">
      <div className="relative">
        <Link to={href} className="block">
          <div className={`relative w-full overflow-hidden bg-neutralbg ${compact ? 'aspect-[4/3]' : 'aspect-[16/10]'}`}>
            <EventImage ev={ev} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
            <div className="absolute left-3 top-3 flex items-center gap-2">
              <CategoryChip category={ev.category} />
              {ev.isCurrentlyFeatured && <FeaturedBadge />}
            </div>
          </div>
        </Link>
        <div className="absolute right-3 top-3">
          <SaveButton saved={saved} onClick={(e) => { e.preventDefault(); onSave(); }} />
        </div>
        {ev.status !== 'published' && (
          <div className="absolute bottom-3 left-3">
            <StatusTag status={ev.status} />
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-4">
        <Link to={href} className="block min-w-0">
          <h3 className="line-clamp-2 text-[16px] font-bold leading-snug text-textprimary">{ev.title}</h3>
        </Link>
        <div className="mt-2 flex min-w-0 flex-col gap-1.5 text-caption text-textmuted">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Calendar1 size={13} className="shrink-0 text-primary" />
            <span className="truncate">{formatDateCard(ev.date)}</span>
          </span>
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Location size={13} className="shrink-0 text-primary" />
            <span className="truncate">{ev.venue}</span>
          </span>
        </div>
        <div className="mt-auto flex items-end justify-between gap-3 pt-4">
          <PriceTag amount={ev.cheapestPrice} original={ev.cheapestOriginalPrice} free={ev.isFree} />
          {footer ? <div className="shrink-0">{footer}</div> : null}
        </div>
      </div>
    </article>
  );
});

/**
 * Compact grid tile — Explore/related grids.
 */
export const EventGridTile = memo(function EventGridTile({
  ev,
  saved,
  onSave,
  href,
}: CardBase & { href: string }) {
  return (
    <article className="group min-w-0 overflow-hidden rounded-[16px] border border-border bg-surface shadow-card transition-[box-shadow,transform] duration-200 hover:-translate-y-[1px] hover:shadow-popover">
      <div className="relative">
        <Link to={href} className="block">
          <div className="relative aspect-[5/4] w-full overflow-hidden bg-neutralbg">
            <EventImage ev={ev} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
            <div className="absolute left-2.5 top-2.5 flex items-center gap-2">
              <CategoryChip category={ev.category} />
              {ev.isCurrentlyFeatured && <FeaturedBadge />}
            </div>
          </div>
        </Link>
        <div className="absolute right-2.5 top-2.5">
          <SaveButton saved={saved} onClick={(e) => { e.preventDefault(); onSave(); }} size={16} />
        </div>
      </div>
      <div className="min-w-0 p-3.5">
        <Link to={href} className="block min-w-0">
          <h3 className="line-clamp-2 text-body font-bold leading-snug text-textprimary">{ev.title}</h3>
        </Link>
        <p className="mt-1.5 truncate text-caption text-textmuted">{ev.venue}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="truncate text-[11px] font-semibold uppercase tracking-[0.03em] text-textmuted">
            {formatDateCard(ev.date)}
          </span>
          <span className="shrink-0 text-caption font-bold text-primary">
            {ev.isFree ? 'Free' : formatCurrency(ev.cheapestPrice, { compact: true })}
          </span>
        </div>
      </div>
    </article>
  );
});
