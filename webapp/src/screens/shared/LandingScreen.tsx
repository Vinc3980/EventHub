/**
 * Public discovery landing (`/`, and the legacy `/landing` URL).
 *
 * The first screen a logged-out visitor sees (section 5.1):
 *  - Hero with headline, search, and category pills over cobalt->deepViolet gradient;
 *  - "Happening this week" row;
 *  - Featured events carousel/grid;
 *  - Browse by category tiles;
 *  - "Why EventHub" row showcasing differentiators (group chats, MoMo, plus-ones, QR);
 *  - "Host your event" banner linking to signup.
 *
 * "Log in" stays a <button> (not a link) so the navigation test's contract holds.
 * The footer and top nav come from AppShell.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Add,
  ArrowRight2,
  Calendar1,
  Heart,
  Location,
  Message,
  Money,
  People,
  Scan,
  SearchNormal,
  Star,
  Ticket,
  UserAdd,
  Wallet1,
} from 'iconsax-react';
import {
  Button,
  CarouselItem,
  EventCarousel,
  EventGridTile,
  HeroCarousel,
  Skeleton,
  type HeroSlide,
} from '../../components/ui';
import { useAuth } from '../../app/AuthProvider';
import { useSavedEvents } from '../../hooks/useSavedEvents';
import { useLive } from '../../db/live';
import { EventService } from '../../services';
import { CATEGORY_META } from '../../layouts/nav/navConfig';
import { CATEGORIES } from '../../lib/constants';
import { categoryGradient, coverCandidatesForCategory } from '../../lib/eventImagery';
import type { Event } from '../../models';

const QUICK_LINKS = [
  { to: '/explore?date=weekend', label: 'This weekend', icon: Calendar1 },
  { to: '/explore?free=1', label: 'Free events', icon: Money },
  { to: '/explore?featured=1', label: 'Featured', icon: Star },
  { to: '/explore?category=wedding', label: 'Weddings', icon: Heart },
  { to: '/explore?category=corporate', label: 'Corporate', icon: Ticket },
  { to: '/explore?near=1', label: 'Near me', icon: Location },
];

/** Hero shows the first five chips plus a "+N more" popover trigger. */
const HERO_CATEGORY_CHIPS = CATEGORIES.slice(0, 5);
const HERO_MORE_CATEGORY_CHIPS = CATEGORIES.slice(5);
const HERO_MORE_CATEGORIES = HERO_MORE_CATEGORY_CHIPS.length;

const CATEGORY_IMAGE_ALT: Record<string, string> = {
  wedding: 'Wedding couple holding a bouquet by a lake',
  funeral: 'Memorial candles glowing during a funeral service',
  corporate: 'Attendees seated at a corporate conference',
  social: 'Friends celebrating together at a party',
  concert: 'Live music performance under stage lights',
  sports: 'Fans and players celebrating at a sporting event',
  religious: 'A quiet place of worship prepared for a service',
  other: 'Guests gathered together at an event',
};

/** Real event photography from the EventHub seed library, one per experience. */
const HERO_SLIDES: HeroSlide[] = [
  {
    src: '/seed/images/social-live-rap.webp',
    alt: 'A crowd watching a live rap performance under stage lights',
    eyebrow: 'Concert',
    caption: 'Live concerts & nightlife',
    objectPosition: '72% 32%',
  },
  {
    src: '/seed/images/wedding-ceremony-confetti.webp',
    alt: 'Newlyweds walking through confetti after their ceremony',
    eyebrow: 'Wedding',
    caption: 'Weddings & ceremonies',
    objectPosition: '74% 42%',
  },
  {
    src: '/seed/images/corporate-conference-audience.webp',
    alt: 'Attendees seated in a conference hall during a talk',
    eyebrow: 'Corporate',
    caption: 'Conferences & workshops',
    objectPosition: '76% 38%',
  },
  {
    src: '/seed/images/social-birthday-party.webp',
    alt: 'Friends celebrating a birthday party together',
    eyebrow: 'Social',
    caption: 'Birthdays & parties',
    objectPosition: '74% 38%',
  },
  {
    src: '/seed/images/social-party-group.webp',
    alt: 'A group of friends gathered at a social event',
    eyebrow: 'Social',
    caption: 'Community & social gatherings',
    objectPosition: '70% 40%',
  },
  {
    src: '/seed/images/funeral-church-night.webp',
    alt: 'A church lit at night for a memorial gathering',
    eyebrow: 'Religious',
    caption: 'Memorials & religious gatherings',
    objectPosition: '74% 42%',
  },
];

const DIFFERENTIATORS = [
  {
    icon: Message,
    title: 'Per-event group chats',
    description: 'Coordinate with organizers and fellow attendees directly in built-in event group chats.',
  },
  {
    icon: Wallet1,
    title: 'MoMo-first payments',
    description: 'Frictionless Mobile Money checkout across MTN, Telecel, and AT with instant tickets.',
  },
  {
    icon: People,
    title: 'Plus-ones & guest lists',
    description: 'Manage invited guests, tracked plus-ones, and send bulk SMS invitations with RSVP links.',
  },
  {
    icon: Scan,
    title: 'QR & seat check-in',
    description: 'Rapid camera ticket scanning and real-time door check-in numbers on event day.',
  },
];

export default function LandingScreen() {
  const { uid } = useAuth();
  const navigate = useNavigate();
  const { isSaved, toggleSave } = useSavedEvents();
  const [term, setTerm] = useState('');
  const [moreCategoriesOpen, setMoreCategoriesOpen] = useState(false);
  const moreCategoriesRef = useRef<HTMLDivElement>(null);
  const eventService = useMemo(() => new EventService(), []);

  // Dismiss the "more categories" popover on outside click or Escape.
  useEffect(() => {
    if (!moreCategoriesOpen) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (moreCategoriesRef.current && !moreCategoriesRef.current.contains(event.target as Node)) {
        setMoreCategoriesOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreCategoriesOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreCategoriesOpen]);

  // Redirect signed-in users hitting / or /landing to /home (section 5.1)
  useEffect(() => {
    if (uid) {
      navigate('/home', { replace: true });
    }
  }, [uid, navigate]);

  const { data: events } = useLive<Event[]>(() => eventService.publishedEventsFeed(), []);

  const sortedEvents = useMemo(() => {
    const rows = [...(events ?? [])].sort((a, b) => b.date.getTime() - a.date.getTime());
    return rows;
  }, [events]);

  const featured = useMemo(
    () => sortedEvents.filter((ev) => ev.isCurrentlyFeatured).slice(0, 4),
    [sortedEvents],
  );

  const thisWeekEvents = useMemo(() => {
    const now = Date.now();
    const sevenDays = now + 7 * 86_400_000;
    return sortedEvents
      .filter((ev) => ev.date.getTime() >= now && ev.date.getTime() <= sevenDays)
      .slice(0, 4);
  }, [sortedEvents]);

  const showcase = featured.length > 0 ? featured : sortedEvents.slice(0, 4);

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    const query = term.trim();
    navigate(query.length > 0 ? `/explore?q=${encodeURIComponent(query)}` : '/explore');
  }

  return (
    <div className="animate-fadeup space-y-12">
      {/* ---- Hero --------------------------------------------------------- */}
      <section
        aria-label="EventHub introduction"
        className="relative isolate -mx-4 -mt-4 overflow-hidden rounded-[24px] border border-border bg-[#FAF7FF] tablet:-mx-6"
      >
        {/* Carousel layer. Below desktop the photo sits on top in a 45vh
            band with no overlay; from desktop up it fills the hero behind
            the content. */}
        <div className="relative h-[45vh] max-h-[420px] min-h-[280px] w-full desktop:absolute desktop:inset-0 desktop:z-0 desktop:h-full desktop:max-h-none desktop:min-h-0">
          <HeroCarousel
            slides={HERO_SLIDES}
            ariaLabel="Event experiences on EventHub"
            variant="background"
            scrim={
              <div
                aria-hidden="true"
                className="hidden h-full w-full desktop:block"
                style={{ backgroundImage: 'var(--hero-scrim)' }}
              />
            }
          />
        </div>

        {/* Foreground layer. From desktop up this is a transparent two-zone
            grid: a min(600px, 48%) content column in normal flow plus an empty
            right zone for the photo. It never clips its children or paints a
            surface over the photograph. Below desktop the content stacks
            under the photo on the section's off-white background. */}
        <div className="eh-hero-foreground pointer-events-none relative z-10 grid grid-cols-1">
          <div className="pointer-events-auto flex min-w-0 flex-col gap-6 self-center content-center">
            <span className="inline-flex w-fit items-center rounded-pill border border-primary/15 bg-primary-6 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-primary">
              Made for Ghana
            </span>

            <div className="flex flex-col gap-3">
              <h1
                className="max-w-[16ch] text-[clamp(2.25rem,4.2vw,3.5rem)] font-extrabold leading-[1.1] tracking-tight text-[#16111f]"
                style={{ textShadow: '0 1px 12px rgba(250, 247, 255, 0.8)' }}
              >
                Book, connect, and celebrate{' '}
                <span className="text-primary">together.</span>
              </h1>
              <p
                className="max-w-[46ch] text-[16px] leading-6 text-[#16111f] tablet:leading-7"
                style={{ textShadow: '0 1px 12px rgba(250, 247, 255, 0.8)' }}
              >
                From weddings and memorials to corporate workshops and parties, discover meaningful gatherings across Ghana or host your own with confidence.
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <form
                role="search"
                onSubmit={submitSearch}
                className="flex w-full items-center gap-2 rounded-full border border-[rgba(109,40,217,0.12)] bg-surface p-1.5 pl-4 shadow-card focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/10"
              >
                <SearchNormal size={20} className="pointer-events-none shrink-0 text-textmuted" />
                <input
                  type="search"
                  value={term}
                  aria-label="Search events, venues, organizers"
                  placeholder="Search events, venues or organizers"
                  onChange={(event) => setTerm(event.target.value)}
                  className="h-11 min-w-0 flex-1 bg-transparent px-1 text-body text-textprimary placeholder:text-neutral focus:outline-none"
                />
                <button
                  type="submit"
                  className="h-11 shrink-0 rounded-full bg-primary px-5 text-button font-bold text-white transition-colors duration-200 hover:bg-primarystrong focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  Search
                </button>
              </form>

              <div ref={moreCategoriesRef} className="relative w-full">
                <div className="eh-hero-chips">
                  {HERO_CATEGORY_CHIPS.map((category) => {
                    const meta = CATEGORY_META[category];
                    return (
                      <Link
                        key={category}
                        to={`/explore?category=${category}`}
                        className="whitespace-nowrap rounded-full border border-[rgba(109,40,217,0.12)] bg-surface px-3.5 py-1.5 text-[13px] font-semibold text-textmuted shadow-card transition-colors duration-200 hover:border-primary/30 hover:bg-primary-6 hover:text-primary"
                      >
                        {meta.label}
                      </Link>
                    );
                  })}
                  {HERO_MORE_CATEGORIES > 0 && (
                    <button
                      type="button"
                      aria-expanded={moreCategoriesOpen}
                      aria-haspopup="dialog"
                      aria-controls="hero-more-categories"
                      onClick={() => setMoreCategoriesOpen((open) => !open)}
                      className="whitespace-nowrap rounded-full border border-[rgba(109,40,217,0.12)] bg-surface px-3.5 py-1.5 text-[13px] font-semibold text-primary shadow-card transition-colors duration-200 hover:border-primary/30 hover:bg-primary-6 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      +{HERO_MORE_CATEGORIES} more
                    </button>
                  )}
                </div>

                {moreCategoriesOpen && (
                  <div
                    id="hero-more-categories"
                    role="dialog"
                    aria-label="More categories"
                    className="absolute left-0 top-full z-30 mt-2 flex max-w-full flex-wrap items-center gap-2 rounded-base border border-[rgba(109,40,217,0.12)] bg-surface p-2 shadow-popover"
                  >
                    {HERO_MORE_CATEGORY_CHIPS.map((category) => {
                      const meta = CATEGORY_META[category];
                      return (
                        <Link
                          key={category}
                          to={`/explore?category=${category}`}
                          onClick={() => setMoreCategoriesOpen(false)}
                          className="whitespace-nowrap rounded-full border border-[rgba(109,40,217,0.12)] bg-surface px-3.5 py-1.5 text-[13px] font-semibold text-textmuted transition-colors duration-200 hover:border-primary/30 hover:bg-primary-6 hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          {meta.label}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button size="lg" icon={<UserAdd size={18} />} onClick={() => navigate('/signup')}>
                Get started
              </Button>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="inline-flex h-12 items-center justify-center rounded-base border border-[rgba(109,40,217,0.12)] bg-surface px-6 text-button font-bold text-textprimary transition-colors duration-200 hover:border-primary/30 hover:bg-primary-6 hover:text-primary"
              >
                Log in
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {[
                { label: 'Discover', value: 'Local events' },
                { label: 'Pay', value: 'MoMo & card' },
                { label: 'Host', value: 'With confidence' },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex h-14 flex-col items-center justify-center rounded-base border border-[rgba(109,40,217,0.12)] bg-surface px-2 text-center"
                >
                  <p className="text-[10px] font-bold uppercase leading-none tracking-[0.08em] text-primary">
                    {item.label}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold leading-none text-textprimary">{item.value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Right zone stays empty so the photograph is the focus. */}
          <div aria-hidden="true" className="hidden desktop:block" />
        </div>
      </section>

{/* ---- Quick event filters ------------------------------------------- */}
      <section aria-label="Event filters" className="relative z-10">
        <div className="flex flex-wrap items-center justify-center gap-2">
          {QUICK_LINKS.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="inline-flex h-10 items-center gap-2 rounded-pill border border-border bg-surface px-4 text-[13px] font-semibold text-textmuted shadow-card transition-colors duration-200 hover:border-primary hover:text-primary"
            >
              <Icon size={16} />
              {label}
            </Link>
          ))}
        </div>
      </section>

      {/* ---- Happening this week (section 5.1) ------------------------------ */}
      {thisWeekEvents.length > 0 && (
        <EventCarousel
          title="Happening this week"
          description="Upcoming events happening over the next 7 days"
          ariaLabel="Happening this week events"
          action={
            <Link
              to="/explore?date=weekend"
              className="inline-flex shrink-0 items-center gap-1 text-button text-primary transition-opacity duration-200 hover:opacity-80"
            >
              See more
              <ArrowRight2 size={14} />
            </Link>
          }
        >
          {thisWeekEvents.map((ev) => (
            <CarouselItem key={ev.id} className="w-[82%] max-w-[320px] tablet:w-[300px] desktop:w-[310px]">
              <EventGridTile
                ev={ev}
                saved={isSaved(ev.id)}
                onSave={() => toggleSave(ev.id)}
                href={`/event/${ev.id}`}
              />
            </CarouselItem>
          ))}
        </EventCarousel>
      )}

      {/* ---- Featured / Newest events carousel ----------------------------- */}
      {events === undefined ? (
        <section aria-label="Events on EventHub">
          <div className="mb-4">
            <h2 className="text-title font-extrabold text-textprimary">Featured events</h2>
            <p className="mt-1 text-caption text-textmuted">Handpicked and trending events across Ghana</p>
          </div>
          <div className="grid grid-cols-2 gap-3 tablet:grid-cols-3 wide:grid-cols-4" aria-busy="true" aria-label="Loading events">
            {[0, 1, 2, 3].map((n) => (
              <Skeleton key={n} className="h-56 w-full" />
            ))}
          </div>
        </section>
      ) : showcase.length === 0 ? (
        <section aria-label="Events on EventHub">
          <div className="mb-4">
            <h2 className="text-title font-extrabold text-textprimary">Newest events</h2>
            <p className="mt-1 text-caption text-textmuted">Handpicked and trending events across Ghana</p>
          </div>
          <div className="rounded-[20px] border border-border bg-surface p-6 text-center shadow-card">
            <p className="text-body text-textmuted">No published events yet. Be the first to list one.</p>
            <div className="mt-4 flex justify-center">
              <Button icon={<Add size={18} />} onClick={() => navigate('/signup')}>
                Create an account to host
              </Button>
            </div>
          </div>
        </section>
      ) : (
        <EventCarousel
          title={featured.length > 0 ? 'Featured events' : 'Newest events'}
          description="Handpicked and trending events across Ghana"
          ariaLabel={featured.length > 0 ? 'Featured events' : 'Newest events'}
          action={
            <Link
              to="/explore"
              className="inline-flex shrink-0 items-center gap-1 text-button text-primary transition-opacity duration-200 hover:opacity-80"
            >
              Explore all
              <ArrowRight2 size={14} />
            </Link>
          }
        >
          {showcase.map((ev) => (
            <CarouselItem key={ev.id} className="w-[82%] max-w-[320px] tablet:w-[300px] desktop:w-[310px]">
              <EventGridTile
                ev={ev}
                saved={isSaved(ev.id)}
                onSave={() => toggleSave(ev.id)}
                href={`/event/${ev.id}`}
              />
            </CarouselItem>
          ))}
        </EventCarousel>
      )}

            {/* ---- Browse by category -------------------------------------------- */}
      <section aria-label="Browse by category">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-primary">Discover by type</p>
            <h2 className="mt-2 min-w-0 text-title font-extrabold text-textprimary">Browse by category</h2>
            <p className="mt-1 text-caption text-textmuted">Find events tailored to each celebration and milestone.</p>
          </div>
          <Link
            to="/explore"
            className="inline-flex shrink-0 items-center gap-1 text-button text-primary transition-opacity duration-200 hover:opacity-80"
          >
            See all
            <ArrowRight2 size={14} />
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 desktop:grid-cols-4">
          {CATEGORIES.map((category) => {
            const meta = CATEGORY_META[category];
            return (
              <Link
                key={category}
                to={`/explore?category=${category}`}
                className="group flex min-w-0 flex-col overflow-hidden rounded-base border border-border bg-surface shadow-card transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-[2px] hover:border-primary/25 hover:shadow-popover focus-visible:outline-offset-4 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <div
                  className="relative aspect-[16/7] overflow-hidden bg-neutralbg"
                  style={{ backgroundImage: categoryGradient(category) }}
                >
                  <img
                    src={coverCandidatesForCategory(category)[0]}
                    alt={CATEGORY_IMAGE_ALT[category] ?? `${meta.label} events`}
                    loading="lazy"
                    decoding="async"
                    width={640}
                    height={280}
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.12),transparent)]" />
                </div>
                <div className="flex min-w-0 flex-1 flex-col p-4">
                  <span className="block min-w-0 text-subtitle font-bold text-textprimary">{meta.label}</span>
                  <span className="mt-1 block min-w-0 text-caption leading-relaxed text-textmuted">
                    {meta.description}
                  </span>
                  <span className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-primary">
                    Browse events
                    <ArrowRight2 size={14} className="transition-transform duration-200 group-hover:translate-x-0.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* ---- Why EventHub (Differentiators - section 5.1 & section 2) ------- */}
      <section aria-label="Why EventHub" className="rounded-[20px] border border-border bg-surface px-6 py-8 tablet:px-8">
        <div className="grid gap-8 desktop:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] desktop:items-start">
          <div className="max-w-[440px]">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-primary">Why EventHub</p>
            <h2 className="mt-3 text-[28px] font-extrabold leading-tight tracking-tight text-textprimary tablet:text-[34px]">
              Built for the way events happen in Ghana.
            </h2>
            <p className="mt-4 text-body leading-7 text-textmuted">
              From discovery to check-in, EventHub brings the practical tools organizers and guests actually need into one clear experience.
            </p>
            <div className="mt-6 h-px w-20 bg-primary/25" aria-hidden="true" />
            <p className="mt-4 text-caption leading-relaxed text-textmuted">
              Designed for weddings, funerals, corporate gatherings, and social celebrations.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2">
            {DIFFERENTIATORS.map((diff, index) => {
              const Icon = diff.icon;
              return (
                <article key={diff.title} className="min-w-0 border-t border-primary/15 pt-5">
                  <div className="flex items-start gap-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-primary/12 bg-primary-6 text-primary">
                      <Icon size={20} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-textmuted">0{index + 1}</p>
                      <h3 className="mt-1 text-[17px] font-bold leading-snug text-textprimary">{diff.title}</h3>
                      <p className="mt-2 text-caption leading-6 text-textmuted">{diff.description}</p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

{/* ---- Hosting pitch -------------------------------------------------- */}
      <section aria-label="Host on EventHub" className="pb-4">
        <div
          className="flex flex-col gap-4 rounded-[20px] p-6 text-white shadow-popover tablet:flex-row tablet:items-center tablet:justify-between"
          style={{ backgroundImage: 'var(--eh-tile-gradient)' }}
        >
          <div className="min-w-0">
            <h2 className="min-w-0 truncate text-title font-extrabold">Hosting an event?</h2>
            <p className="mt-1 min-w-0 text-body text-white/85">
              Sell tickets with MoMo, send SMS invitations and check guests in at the door with just 2% platform fee.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link
              to="/signup"
              className="inline-flex h-11 items-center gap-2 rounded-base bg-white px-4 text-button text-primary transition-[filter] duration-200 hover:brightness-95"
            >
              <Add size={18} />
              Create event
            </Link>
            <Link
              to="/help/hosting-basics"
              className="inline-flex h-11 items-center gap-2 rounded-base border border-white/40 px-4 text-button text-white transition-colors duration-200 hover:bg-white/10"
            >
              How it works
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
