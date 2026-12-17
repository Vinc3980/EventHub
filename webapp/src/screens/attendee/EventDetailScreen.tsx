import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDown2,
  ArrowLeft2,
  ArrowRight2,
  Calendar1,
  CloseCircle,
  Flag,
  Gallery,
  InfoCircle,
  Location,
  Map,
  More,
  NotificationBing,
  People,
  Star,
  Timer,
} from 'iconsax-react';
import {
  Avatar,
  Button,
  CoverMedia,
  EmptyState,
  ErrorState,
  EventGridTile,
  FeaturedBadge,
  IconButton,
  SaveButton,
  Sheet,
  Skeleton,
  Stars,
} from '../../components/ui';
import EventReportDialog from '../../components/EventReportDialog';
import { AppVideoPlayer } from '../../components/media/AppVideoPlayer';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { useLive } from '../../db/live';
import { db } from '../../db/db';
import { useSavedEvents } from '../../hooks/useSavedEvents';
import {
  EventService,
  eventScheduleService,
  followService,
  guestListService,
  postService,
  RegistrationService,
  reviewService,
  WaitlistService,
} from '../../services';
import {
  Event,
  WaitlistEntry,
  type EventScheduleItem,
  type GuestListEntry,
  type Post,
  type Review,
} from '../../models';
import { formatCurrency, formatDateLong, formatListStamp } from '../../lib/format';
import { coverCandidatesForCategory, resolveEventCover } from '../../lib/eventImagery';
import { seedVideoPoster } from '../../lib/videoPoster';

function EditorialSection({
  title,
  icon,
  count,
  defaultOpen = false,
  children,
}: {
  title: string;
  icon: ReactNode;
  count?: number;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return (
    <section className="border-t border-border py-5">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((value) => !value)}
        className="group flex w-full items-start gap-3 text-left"
      >
        <span className="mt-0.5 shrink-0 text-primary [&>svg]:block">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-3">
            <span className="min-w-0 truncate text-[15px] font-bold tracking-[0.01em] text-textprimary">{title}</span>
            {count != null && <span className="shrink-0 text-caption text-textmuted">{count}</span>}
          </span>
          <span className="mt-1 block h-px w-12 bg-primary/20 transition-all duration-200 group-hover:w-16" aria-hidden="true" />
        </span>
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-textmuted transition-colors duration-200 group-hover:border-primary/20 group-hover:text-primary">
          <ArrowDown2 size={16} className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>
      <div
        id={contentId}
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
      >
        <div className="overflow-hidden">
          <div className="pl-8 pt-4">{children}</div>
        </div>
      </div>
    </section>
  );
}

function EventGallery({ event }: { event: Event }) {
  const media = useMemo(() => {
    const urls = event.allMediaUrls.filter((u) => typeof u === 'string' && u.trim() !== '');
    if (urls.length > 0) return urls;
    return [resolveEventCover(event)];
  }, [event]);

  const [index, setIndex] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [touchStart, setTouchStart] = useState<number | null>(null);

  useEffect(() => { setIndex(0); }, [event.id]);

  const total = media.length;
  const safeIndex = Math.min(index, Math.max(0, total - 1));
  const current = media[safeIndex] ?? resolveEventCover(event);
  const canNav = total > 1;

  const go = (dir: -1 | 1) => {
    setIndex((i) => {
      const next = i + dir;
      if (next < 0) return total - 1;
      if (next >= total) return 0;
      return next;
    });
  };

  useEffect(() => {
    if (!lightbox) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(false);
      if (e.key === 'ArrowRight') setIndex((i) => (i + 1 >= total ? 0 : i + 1));
      if (e.key === 'ArrowLeft') setIndex((i) => (i - 1 < 0 ? total - 1 : i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [lightbox, total]);

  const onTouchStart = (e: React.TouchEvent) => setTouchStart(e.touches[0]?.clientX ?? null);
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStart == null) return;
    const dx = (e.changedTouches[0]?.clientX ?? touchStart) - touchStart;
    if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
    setTouchStart(null);
  };

  const renderMedia = (url: string, className: string) => {
    if (Event.isVideo(url)) {
      return (
        <AppVideoPlayer
          src={url}
          poster={seedVideoPoster(url)}
          className={className}
          autoPlayMuted
          loop
        />
      );
    }
    return (
      <CoverMedia
        url={url}
        fallbackSrc={coverCandidatesForCategory(event.category)}
        className={className}
        alt={event.title}
        fallback={
          <div className={className} style={{ backgroundImage: 'linear-gradient(135deg, #6D28D9 0%, #2B124F 100%)' }} aria-hidden="true" />
        }
      />
    );
  };

  return (
    <div className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
      <div
        className="relative aspect-[16/9] w-full overflow-hidden bg-neutralbg tablet:aspect-[16/8]"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <button type="button" className="h-full w-full" onClick={() => setLightbox(true)} aria-label="Open image gallery">
          <div key={current} className="h-full w-full animate-fadeup">
            {renderMedia(current, 'h-full w-full object-cover')}
          </div>
        </button>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-black/5" />
        {canNav && (
          <>
            <button type="button" aria-label="Previous image" onClick={(e) => { e.stopPropagation(); go(-1); }} className="absolute left-3 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-surface/90 text-textprimary shadow-card backdrop-blur transition-[transform,background-color] duration-150 hover:bg-surface active:scale-[0.97]">
              <ArrowLeft2 size={18} />
            </button>
            <button type="button" aria-label="Next image" onClick={(e) => { e.stopPropagation(); go(1); }} className="absolute right-3 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-surface/90 text-textprimary shadow-card backdrop-blur transition-[transform,background-color] duration-150 hover:bg-surface active:scale-[0.97]">
              <ArrowRight2 size={18} />
            </button>
          </>
        )}
        <div className="absolute bottom-3 left-3 flex items-center gap-2">
          <span className="rounded-pill bg-surface/92 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-textprimary backdrop-blur">{event.category}</span>
          {event.isCurrentlyFeatured && <FeaturedBadge />}
        </div>
        {canNav && <div className="absolute bottom-3 right-3 rounded-pill bg-black/45 px-3 py-1 text-caption font-semibold text-white backdrop-blur">{safeIndex + 1} / {total}</div>}
      </div>

      {canNav && (
        <div className="border-t border-border bg-surface px-4 py-3">
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {media.map((url, i) => (
              <button key={`${url}-${i}`} type="button" aria-label={`View image ${i + 1}`} aria-current={i === safeIndex} onClick={() => setIndex(i)} className={`relative h-14 w-20 shrink-0 overflow-hidden rounded-md border transition-all duration-150 ${i === safeIndex ? 'border-primary ring-2 ring-primary/15' : 'border-border opacity-75 hover:opacity-100'}`}>
                {Event.isVideo(url) ? (
                  <div className="flex h-full w-full items-center justify-center bg-neutralbg text-[10px] font-bold text-textmuted">Video</div>
                ) : (
                  <CoverMedia url={url} fallbackSrc={coverCandidatesForCategory(event.category)} className="h-full w-full object-cover" alt="" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {lightbox && (
        <div className="fixed inset-0 z-[80] flex flex-col bg-black/92" role="dialog" aria-modal="true" aria-label="Event gallery">
          <div className="flex items-center justify-between gap-4 px-4 py-3 text-white">
            <p className="min-w-0 truncate text-body font-semibold">{event.title}</p>
            <div className="flex items-center gap-2">
              {canNav && <span className="text-caption text-white/75">{safeIndex + 1} / {total}</span>}
              <button type="button" aria-label="Close gallery" onClick={() => setLightbox(false)} className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20">
                <CloseCircle size={22} />
              </button>
            </div>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            {canNav && <button type="button" aria-label="Previous image" onClick={() => go(-1)} className="absolute left-4 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20"><ArrowLeft2 size={20} /></button>}
            <div className="flex h-full w-full max-w-6xl items-center justify-center">
              <div key={`lb-${current}`} className="max-h-full w-full animate-fadeup">
                {renderMedia(current, 'mx-auto max-h-[78vh] w-auto max-w-full rounded-md object-contain')}
              </div>
            </div>
            {canNav && <button type="button" aria-label="Next image" onClick={() => go(1)} className="absolute right-4 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20"><ArrowRight2 size={20} /></button>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function EventDetailScreen() {
  const { eventId = '' } = useParams();
  const { uid } = useAuth();
  const { success, error: showError } = useToast();
  const navigate = useNavigate();
  const { isSaved, toggleSave } = useSavedEvents();

  const eventService = new EventService();
  const registrationService = new RegistrationService();
  const waitlistService = new WaitlistService();

  const [retry, setRetry] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [joining, setJoining] = useState<string | null>(null);

  const {
    data: event,
    loading,
    error,
  } = useLive<Event | null>(() => eventService.getEvent(eventId), [eventId, retry]);

  const profiles = useLive<Record<string, { name: string; avatarUrl: string }>>(
    async () => {
      const rows = await db.users.toArray();
      const map: Record<string, { name: string; avatarUrl: string }> = {};
      for (const row of rows) {
        map[String(row.uid ?? '')] = {
          name: String(row.name ?? ''),
          avatarUrl: String(row.avatarUrl ?? ''),
        };
      }
      return map;
    },
    [retry],
  ).data;

  const guestList =
    useLive<GuestListEntry[]>(() => guestListService.guestListForEvent(eventId), [eventId, retry])
      .data ?? [];

  const schedule =
    useLive<EventScheduleItem[]>(
      () => eventScheduleService.scheduleForEvent(eventId),
      [eventId, retry],
    ).data ?? [];

  const updates =
    useLive<Post[]>(() => postService.postsForEvent(eventId), [eventId, retry]).data ?? [];

  const reviews =
    useLive<Review[]>(() => reviewService.reviewsForEvent(eventId), [eventId, retry]).data ?? [];

  const bookings =
    useLive(() => registrationService.bookingsForEvent(eventId), [eventId, retry]).data ?? [];

  const bookingKey = bookings.map((booking) => booking.id).join(',');

  const attendeeCount =
    useLive<number>(() => eventService.confirmedAttendeeCount(eventId), [eventId, retry, bookingKey])
      .data ?? 0;

  const eventAvailability = useLive(
    () => registrationService.availability(eventId),
    [eventId, retry, bookingKey],
  ).data;
  const capacity = eventAvailability?.tiers;
  const maxTicketsPerBooking = eventAvailability?.maxTicketsPerBooking ?? 0;

  const attendeeRows = useLive<{ id: string; name: string; seat: string; checkedIn: boolean }[]>(
    async () => {
      const rows: { id: string; name: string; seat: string; checkedIn: boolean }[] = [];
      for (const booking of bookings) {
        const reg = await db.registrations.get(booking.regId);
        rows.push({
          id: booking.id,
          name: String(reg?.fullName ?? 'Attendee'),
          seat: booking.seatNumber,
          checkedIn: booking.checkedIn,
        });
      }
      return rows;
    },
    [bookingKey],
  ).data;

  const organizerId = event?.ownerId ?? '';
  const isFollowing =
    useLive<boolean>(
      () => followService.isFollowingStream(uid ?? '', organizerId),
      [uid, organizerId],
    ).data ?? false;

  const organizer = profiles?.[organizerId];

  const mapHref = useMemo(() => {
    if (!event) return '';
    return `https://www.google.com/maps/search/?api=1&query=${event.lat},${event.lng}`;
  }, [event]);

  const publishedFeed = useLive<Event[]>(() => eventService.publishedEventsFeed(), [eventId]).data;
  const relatedEvents = useMemo(() => {
    const now = Date.now();
    return (publishedFeed ?? [])
      .filter((ev) => ev.id !== eventId)
      .sort((a, b) => {
        const aCat = a.category === event?.category ? 1 : 0;
        const bCat = b.category === event?.category ? 1 : 0;
        if (aCat !== bCat) return bCat - aCat;
        const aUpcoming = a.date.getTime() >= now ? 1 : 0;
        const bUpcoming = b.date.getTime() >= now ? 1 : 0;
        if (aUpcoming !== bUpcoming) return bUpcoming - aUpcoming;
        return a.date.getTime() - b.date.getTime();
      })
      .slice(0, 4);
  }, [publishedFeed, eventId, event?.category]);

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading event">
        <Skeleton className="h-56 w-full" radius="rounded-lg" />
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Could not load event." onRetry={() => setRetry((n) => n + 1)} />;
  }

  if (!event) {
    return <EmptyState title="Event not found." />;
  }

  const isFree = event.isFree;
  const cheapest = event.cheapestPrice;
  const allSoldOut =
    event.ticketTypes.length > 0 &&
    capacity != null &&
    event.ticketTypes.every((tier) => (capacity[tier.name] ?? 0) <= 0);

  async function joinWaitlist(tierName: string) {
    if (!uid) return;
    setJoining(tierName);
    try {
      const position = await waitlistService.joinWaitlist(
        new WaitlistEntry({
          id: '',
          eventId,
          userId: uid,
          ticketType: tierName,
          position: 0,
          createdAt: new Date(),
        }),
      );
      success(`You're #${position} on the waitlist for ${tierName}.`);
    } catch {
      showError('Something went wrong.');
    } finally {
      setJoining(null);
    }
  }

  async function toggleFollow() {
    if (!uid || !organizerId) return;
    try {
      await followService.toggleFollow(uid, organizerId);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Something went wrong.');
    }
  }

  /**
   * Ticket panel — rendered in the sticky right column on desktop and inline
   * above the sections on phones/tablets. `withCta` is false on mobile because
   * the sticky bottom bar carries the same call to action there.
   */
  const renderTickets = (withCta: boolean) => {
    return (
      <section className="overflow-hidden rounded-lg border border-border bg-surface shadow-card">
        <div className="border-b border-border px-4 py-3.5">
          <h2 className="text-subtitle text-textprimary">Select ticket</h2>
        </div>
        {event.ticketTypes.length === 0 && (
          <p className="px-4 py-4 text-body text-textmuted">Free entry</p>
        )}
        {event.ticketTypes.map((tier) => {
          const remaining = capacity?.[tier.name];
          const soldOut = remaining === 0;
          return (
            <div
              key={tier.name}
              className="flex items-center justify-between gap-3 border-b border-border px-4 py-3.5 last:border-b-0"
            >
              <div className="min-w-0">
                <p className="truncate text-body font-bold text-textprimary">{tier.name}</p>
                <p className="truncate text-caption text-textmuted">
                  {soldOut
                    ? 'Sold out'
                    : remaining != null && remaining >= 0
                      ? `${remaining} of ${tier.capacity} left`
                      : `${tier.capacity} left`}
                  {tier.maxPerBooking && tier.maxPerBooking > 0
                    ? ` · limit ${tier.maxPerBooking} per booking`
                    : ''}
                </p>
                <span className="mt-1 inline-block">
                  {tier.effectivePrice > 0 ? (
                    <span className="text-body font-bold text-primary">
                      {formatCurrency(tier.effectivePrice)}
                    </span>
                  ) : (
                    <span className="text-body font-bold text-success">Free</span>
                  )}
                </span>
              </div>
              {soldOut ? (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={joining === tier.name}
                  onClick={() => void joinWaitlist(tier.name)}
                >
                  Join waitlist
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() =>
                    navigate(`/event/${eventId}/register`, { state: { tier: tier.name } })
                  }
                >
                  {tier.effectivePrice > 0
                    ? formatCurrency(tier.effectivePrice, { compact: true })
                    : 'Free'}
                </Button>
              )}
            </div>
          );
        })}
        {event.ticketTypes.length > 0 && maxTicketsPerBooking > 0 && (
          <p className="border-b border-border px-4 py-2.5 text-caption text-textmuted">
            Up to {maxTicketsPerBooking} {maxTicketsPerBooking === 1 ? 'ticket' : 'tickets'} per booking
          </p>
        )}
        {withCta && (
          <div className="border-t border-border p-4">
            {allSoldOut ? (
              <Button fullWidth size="lg" variant="secondary" disabled>
                Sold out
              </Button>
            ) : (
              <Button
                fullWidth
                size="lg"
                onClick={() => navigate(`/event/${eventId}/register`)}
              >
                {isFree ? 'RSVP Free' : `Get Tickets: ${formatCurrency(cheapest, { compact: true })}`}
              </Button>
            )}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="animate-fadeup pb-4">
      <div className="grid grid-cols-1 gap-6 desktop:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <EventGallery event={event} />

          <div className="mt-6 border-b border-border pb-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-primary">{event.category}{event.programme ? ` · ${event.programme}` : ''}</p>
                <h1 className="mt-2 text-display font-extrabold tracking-tight text-textprimary">{event.title}</h1>
                <div className="mt-4 flex flex-col gap-2 text-body text-textmuted">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <Calendar1 size={16} className="shrink-0 text-primary" />
                    <span className="min-w-0">{formatDateLong(event.date)}</span>
                  </span>
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <Location size={16} className="shrink-0 text-primary" />
                    <span className="min-w-0">{event.venue}</span>
                  </span>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <SaveButton saved={isSaved(event.id)} onClick={() => toggleSave(event.id)} />
                <IconButton label="More" className="border border-border bg-surface" onClick={() => setMenuOpen(true)}>
                  <More size={20} />
                </IconButton>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-3 border-t border-border pt-5">
              <Avatar name={organizer?.name ?? 'Organizer'} url={organizer?.avatarUrl} size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-caption text-textmuted">Organized by</p>
                <Link to={`/u/${organizerId}`} className="block truncate text-body font-bold text-textprimary hover:text-primary">
                  {organizer?.name ?? 'Organizer'}
                </Link>
              </div>
              <Button size="sm" variant={isFollowing ? 'outline' : 'primary'} onClick={() => void toggleFollow()}>
                {isFollowing ? 'Following' : 'Follow'}
              </Button>
            </div>

            {attendeeCount > 0 && (
              <p className="mt-4 text-caption text-textmuted">
                {attendeeCount === 1 ? '1 person is attending' : `${attendeeCount} people are attending`}
              </p>
            )}
          </div>

          <div className="mt-4 desktop:hidden">{renderTickets(false)}</div>

          <div className="mt-2">
            <EditorialSection title="About the event" icon={<InfoCircle size={18} />} defaultOpen>
              <p className="whitespace-pre-line text-body leading-7 text-textmuted">{event.description || 'No description provided yet.'}</p>
            </EditorialSection>

            <EditorialSection title="Schedule / Programme" icon={<Timer size={18} />} count={schedule.length}>
              {schedule.length === 0 ? (
                <p className="text-body text-textmuted">No schedule yet.</p>
              ) : (
                <div className="space-y-4">
                  {schedule.map((item) => (
                    <div key={item.id} className="grid gap-1 border-l-2 border-primary/15 pl-4 tablet:grid-cols-[140px_minmax(0,1fr)] tablet:gap-4">
                      <span className="text-caption font-bold uppercase tracking-[0.04em] text-primary">
                        {item.dayLabel}{item.time ? ` · ${item.time}` : ''}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-body font-semibold text-textprimary">{item.title}</span>
                        {item.details && <span className="mt-1 block text-caption leading-6 text-textmuted">{item.details}</span>}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </EditorialSection>

            <EditorialSection title="Guest list" icon={<People size={18} />} count={guestList.length + (attendeeRows?.length ?? 0)}>
              <div className="space-y-5">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-textmuted">Honored guests ({guestList.length})</p>
                  <div className="mt-3 space-y-2">
                    {guestList.length === 0 && <p className="text-body text-textmuted">No guests yet.</p>}
                    {guestList.map((guest) => (
                      <div key={guest.id} className="flex items-center gap-3">
                        <Avatar name={guest.fullName} size={32} />
                        <span className="min-w-0 truncate text-body text-textprimary">{guest.fullName}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="border-t border-border pt-4">
                  <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-textmuted">Attendees ({attendeeRows?.length ?? 0})</p>
                  <div className="mt-3 space-y-2">
                    {(attendeeRows ?? []).length === 0 && <p className="text-body text-textmuted">No guests yet.</p>}
                    {(attendeeRows ?? []).map((row) => (
                      <div key={row.id} className="flex items-center gap-3">
                        <Avatar name={row.name} size={32} />
                        <span className="min-w-0 flex-1 truncate text-body text-textprimary">{row.name}</span>
                        <span className="shrink-0 text-caption text-textmuted">{row.checkedIn ? `Checked in · ${row.seat}` : row.seat}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </EditorialSection>

            <EditorialSection title="Updates" icon={<NotificationBing size={18} />} count={updates.length}>
              {updates.length === 0 ? (
                <p className="text-body text-textmuted">No updates yet.</p>
              ) : (
                <div className="space-y-5">
                  {updates.map((post) => (
                    <article key={post.id} className="flex gap-3 border-b border-border pb-5 last:border-b-0 last:pb-0">
                      <Avatar name={profiles?.[post.authorId]?.name ?? 'Organizer'} size={36} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="min-w-0 truncate text-body font-bold text-textprimary">{profiles?.[post.authorId]?.name ?? 'Organizer'}</span>
                          <span className="shrink-0 text-caption text-textmuted">{formatListStamp(post.timestamp)}</span>
                        </div>
                        <p className="mt-1 whitespace-pre-line text-body leading-6 text-textmuted">{post.text}</p>
                        {post.mediaUrl && (post.isVideo ? (
                          <AppVideoPlayer src={post.mediaUrl} className="mt-3 max-h-64 w-full rounded-md" muted loop />
                        ) : (
                          <img src={post.mediaUrl} alt="" loading="lazy" className="mt-3 max-h-64 w-full rounded-md object-cover" />
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </EditorialSection>

            <EditorialSection title="Reviews" icon={<Star size={18} />} count={reviews.length}>
              {reviews.length === 0 ? (
                <p className="text-body text-textmuted">No reviews yet.</p>
              ) : (
                <div className="space-y-4">
                  {reviews.map((review) => (
                    <div key={review.id} className="flex gap-3 border-b border-border pb-4 last:border-b-0 last:pb-0">
                      <Avatar name={profiles?.[review.userId]?.name ?? 'Guest'} size={36} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 truncate text-body font-bold text-textprimary">{profiles?.[review.userId]?.name ?? 'Guest'}</span>
                          <Stars value={review.rating} size={14} />
                        </div>
                        {review.comment && <p className="mt-1 text-body leading-6 text-textmuted">{review.comment}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </EditorialSection>

            <EditorialSection title="Venue and location" icon={<Map size={18} />} defaultOpen>
              <p className="text-body font-semibold text-textprimary">{event.venue}</p>
              {event.venueAddress && <p className="mt-1 text-body text-textmuted">{event.venueAddress}</p>}
              <a href={mapHref} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 text-button text-primary transition-opacity duration-200 hover:opacity-80">
                <Map size={16} />
                View on map
              </a>
            </EditorialSection>

            {event.status === 'completed' && (
              <EditorialSection title="Photos" icon={<Gallery size={18} />} count={event.allMediaUrls.length}>
                <div className="grid grid-cols-2 gap-3 tablet:grid-cols-3">
                  {event.allMediaUrls.slice(0, 6).map((url) => (
                    <CoverMedia key={url} url={url} className="aspect-square w-full rounded-md object-cover" />
                  ))}
                </div>
                <div className="mt-3">
                  <Link to={`/event/${eventId}/photos`} className="text-button text-primary transition-opacity duration-200 hover:opacity-80">
                    See all photos
                  </Link>
                </div>
              </EditorialSection>
            )}
          </div>
        </div>

        <aside className="hidden desktop:block" aria-label="Tickets">
          <div className="sticky top-[88px]">{renderTickets(true)}</div>
        </aside>
      </div>

      {relatedEvents.length > 0 && (
        <section className="mt-10 border-t border-border pt-8" aria-label="More events">
          <div className="mb-4 flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-primary">More to explore</p>
              <h2 className="mt-2 text-title font-extrabold text-textprimary">You might also like</h2>
              <p className="mt-1 text-caption text-textmuted">More upcoming events and picks from the community.</p>
            </div>
            <Link to="/explore" className="inline-flex shrink-0 items-center gap-1 text-button text-primary transition-opacity duration-200 hover:opacity-80">
              Explore all
              <ArrowRight2 size={14} />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 tablet:grid-cols-3 wide:grid-cols-4">
            {relatedEvents.map((ev) => (
              <EventGridTile key={ev.id} ev={ev} saved={isSaved(ev.id)} onSave={() => toggleSave(ev.id)} href={`/event/${ev.id}`} />
            ))}
          </div>
        </section>
      )}

      <div className="sticky bottom-[68px] z-30 -mx-4 mt-4 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur desktop:hidden">
        {allSoldOut ? (
          <Button fullWidth size="lg" variant="secondary" disabled>
            Sold out
          </Button>
        ) : (
          <Button fullWidth size="lg" onClick={() => navigate(`/event/${eventId}/register`)}>
            {isFree ? 'RSVP Free' : `Get Tickets: ${formatCurrency(cheapest, { compact: true })}`}
          </Button>
        )}
      </div>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Event options">
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            setReportOpen(true);
          }}
          className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left text-body text-danger transition-colors duration-200 hover:bg-dangerbg"
        >
          <Flag size={18} />
          Report event
        </button>
      </Sheet>

      <EventReportDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        targetType="event"
        targetId={eventId}
      />
    </div>
  );
}
