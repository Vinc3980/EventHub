import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  Add,
  ArrowLeft2,
  ArrowRight2,
  Bookmark,
  Calendar1,
  Calendar2,
  Home2,
  Location,
  Message,
  People,
  Profile,
  SearchNormal,
  ShieldTick,
  Ticket,
  User,
  type Icon,
} from 'iconsax-react';
import { EmptyState, ErrorState, Sheet } from '../../components/ui';
import { CommentsPanel } from '../../components/feed/CommentsPanel';
import { Composer } from '../../components/feed/Composer';
import { PostFrame, PostFrameSkeleton } from '../../components/feed/PostFrame';
import { SuggestedUsers } from '../../components/SuggestedUsers';
import { effectiveRole, useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { useBookings } from '../../components/SocialData';
import { db } from '../../db/db';
import { useLive } from '../../db/live';
import { useIsWide } from '../../hooks/useBreakpoint';
import { followService, postService } from '../../services';
import { formatDateCard } from '../../lib/format';
import { Event, type Post } from '../../models';

type FeedTab = 'foryou' | 'following';

interface AuthorBrief {
  name: string;
  avatarUrl: string;
}

interface FeedNavItem {
  id: string;
  label: string;
  icon: Icon;
  to?: string;
  tab?: FeedTab;
}

function greetingForHour(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeScreen() {
  const { uid, user } = useAuth();
  const { error: showError } = useToast();
  const isWide = useIsWide();
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const initialTab: FeedTab = params.get('feed') === 'following' ? 'following' : 'foryou';
  const [tab, setTab] = useState<FeedTab>(initialTab);
  const [retry, setRetry] = useState(0);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [sheetPostId, setSheetPostId] = useState<string | null>(null);
  // The right rail can be collapsed so the media feed takes the full width.
  const [commentsOpen, setCommentsOpen] = useState(true);
  // `?compose=1` opens the composer once; the param is dropped so a reload
  // does not reopen it.
  const [composeOnMount] = useState(params.get('compose') === '1');
  // Set when the user explicitly closes the comments (via the post icon), so
  // the auto-select effect below does not immediately reopen the first post.
  const manuallyClosed = useRef(false);

  // User bookings and next upcoming event text
  const { data: bookings } = useBookings(uid);
  const upcomingEventIds = useMemo(
    () => (bookings ?? []).filter((b) => b.status === 'confirmed').map((b) => b.eventId),
    [bookings],
  );

  const nextEvent = useLive<Event | null>(async () => {
    let best: Event | null = null;
    for (const eventId of Array.from(new Set(upcomingEventIds))) {
      const raw = await db.events.get(eventId);
      if (!raw) continue;
      const event = new Event(raw as unknown as Event);
      const eventTime = event.date.getTime();
      if (eventTime < Date.now()) continue;
      if (!best || eventTime < best.date.getTime()) {
        best = event;
      }
    }
    return best;
  }, [upcomingEventIds.join(',')]);

  // Trending events for the right rail default view
  const trendingEvents = useLive<Event[]>(async () => {
    const all = await db.events.toArray();
    return all
      .map((row) => new Event(row as unknown as Event))
      .filter((e) => e.date.getTime() >= Date.now())
      .slice(0, 3);
  }, []).data ?? [];

  // Compact social navigation. Everyone can host, so Host is always present;
  // Admin is only shown for admin accounts.
  const navItems = useMemo<FeedNavItem[]>(() => {
    const items: FeedNavItem[] = [
      { id: 'foryou', label: 'For You', icon: Home2, tab: 'foryou' },
      { id: 'explore', label: 'Explore', icon: SearchNormal, to: '/explore' },
      { id: 'following', label: 'Following', icon: People, tab: 'following' },
      { id: 'tickets', label: 'Tickets', icon: Ticket, to: '/tickets' },
      { id: 'saved', label: 'Saved', icon: Bookmark, to: '/saved' },
      { id: 'chats', label: 'Chats', icon: Message, to: '/chats' },
      { id: 'host', label: 'Host', icon: Add, to: '/host' },
      { id: 'profile', label: 'Profile', icon: Profile, to: '/profile' },
    ];
    if (effectiveRole(user) === 'admin') {
      items.push({ id: 'admin', label: 'Admin', icon: ShieldTick, to: '/admin' });
    }
    return items;
  }, [user]);

  const followingIds =
    useLive<string[]>(() => followService.followingIds(uid ?? ''), [uid]).data ?? [];
  const followKey = followingIds.join(',');

  const { data: posts, loading, error } = useLive<Post[]>(
    () =>
      tab === 'foryou'
        ? postService.feedPosts()
        : postService.feedPostsByAuthors(followingIds.filter((id) => id.length > 0)),
    [tab, followKey, retry],
  );

  const profiles =
    useLive<Record<string, AuthorBrief>>(
      async () => {
        const rows = await db.users.toArray();
        const map: Record<string, AuthorBrief> = {};
        for (const row of rows) {
          map[String(row.uid ?? '')] = {
            name: String(row.name ?? ''),
            avatarUrl: String(row.avatarUrl ?? ''),
          };
        }
        return map;
      },
      [retry],
    ).data ?? {};

  const eventTitles =
    useLive<Record<string, string>>(
      async () => {
        const rows = await db.events.toArray();
        const map: Record<string, string> = {};
        for (const row of rows) {
          map[String(row.id ?? '')] = String(row.title ?? '');
        }
        return map;
      },
      [retry],
    ).data ?? {};

  const feed = posts ?? [];
  const selectedPost = feed.find((post) => post.id === selectedPostId);
  const selectedCommentCount = selectedPost?.comments.length ?? 0;

  // Keep the comment panel pointed at a post that is actually on screen — but
  // never reopen a selection the user just closed on purpose.
  useEffect(() => {
    if (posts === undefined) return;
    if (posts.length === 0) {
      setSelectedPostId(null);
      return;
    }
    if (manuallyClosed.current) return;
    if (selectedPostId === null || !posts.some((post) => post.id === selectedPostId)) {
      setSelectedPostId(posts[0].id);
    }
  }, [posts, selectedPostId]);

  // Growing into the wide layout replaces the overlay with the right rail.
  useEffect(() => {
    if (isWide) setSheetPostId(null);
  }, [isWide]);

  // A collapsed rail stays mounted (so playback and the draft survive) but must
  // not be reachable by keyboard while it is visually gone.
  const commentsRail = useRef<HTMLElement>(null);
  useEffect(() => {
    const rail = commentsRail.current;
    if (!rail) return;
    if (commentsOpen) rail.removeAttribute('inert');
    else rail.setAttribute('inert', '');
  }, [commentsOpen]);

  // Drop `?compose=1` from the URL once it has been honoured.
  useEffect(() => {
    if (params.get('compose') !== '1') return;
    const next = new URLSearchParams(params);
    next.delete('compose');
    setParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const firstName = (user?.name ?? '').trim().split(/\s+/)[0] ?? '';
  const greeting = greetingForHour(new Date().getHours());

  function toggleComments(postId: string) {
    if (isWide) {
      // The rail stays mounted and keeps its selected post; the toggle only
      // changes how much horizontal space it occupies.
      if (selectedPostId === postId) {
        setCommentsOpen((open) => !open);
      } else {
        setSelectedPostId(postId);
        setCommentsOpen(true);
      }
      manuallyClosed.current = false;
      return;
    }

    // Below the wide layout the rail is replaced by an overlay Sheet.
    const isOpen = selectedPostId === postId && sheetPostId === postId;
    if (isOpen) {
      setSelectedPostId(null);
      setSheetPostId(null);
      manuallyClosed.current = true;
      return;
    }
    manuallyClosed.current = false;
    setSelectedPostId(postId);
    setSheetPostId(postId);
  }

  function handleLike(post: Post) {
    if (!uid) {
      showError('Sign in to like posts.');
      return;
    }
    postService.toggleLike(post.id, uid).catch((err: unknown) => {
      showError(`Could not update like: ${err instanceof Error ? err.message : String(err)}`);
    });
  }

  function isNavItemActive(item: FeedNavItem): boolean {
    return item.tab ? tab === item.tab : !!item.to && pathname.startsWith(item.to);
  }

  function renderFeed() {
    if (error) {
      return (
        <div className="rounded-lg border border-feedborder bg-surface p-2">
          <ErrorState title="Could not load posts." onRetry={() => setRetry((n) => n + 1)} />
        </div>
      );
    }
    if (loading && posts === undefined) {
      return (
        <div className="space-y-4" aria-busy="true" aria-label="Loading posts">
          <PostFrameSkeleton />
          <PostFrameSkeleton />
          <PostFrameSkeleton />
        </div>
      );
    }
    if (feed.length === 0) {
      const recommend = <SuggestedUsers limit={5} className="mt-4" />;
      if (tab === 'foryou') {
        return (
          <div className="rounded-lg border border-feedborder bg-surface p-2">
            <EmptyState
              icon={<Calendar2 size={26} />}
              title="No posts yet — check back soon."
              body="Follow people below — their posts will show up here."
            />
            {recommend}
          </div>
        );
      }
      if (!uid) {
        return (
          <div className="rounded-lg border border-feedborder bg-surface p-2">
            <EmptyState
              icon={<User size={26} />}
              title="Sign in to see posts from people you follow."
            />
          </div>
        );
      }
      if (followingIds.length === 0) {
        return (
          <div className="rounded-lg border border-feedborder bg-surface p-2">
            <EmptyState
              icon={<User size={26} />}
              title="You are not following anyone yet."
              body="Start with these suggestions — their posts will fill your Following feed."
            />
            {recommend}
          </div>
        );
      }
      return (
        <div className="rounded-lg border border-feedborder bg-surface p-2">
          <EmptyState
            icon={<Calendar2 size={26} />}
            title="No posts from people you follow yet."
            body="Follow a few more people below and their posts will show up here."
          />
          {recommend}
        </div>
      );
    }
    return (
      <div className="space-y-4">
        {feed.map((post) => (
          <PostFrame
            key={post.id}
            post={post}
            author={profiles[post.authorId]}
            eventTitle={post.eventId ? eventTitles[post.eventId] : undefined}
            liked={uid !== null && post.likeIds.includes(uid)}
            selected={post.id === selectedPostId}
            onLike={handleLike}
            onComment={(target) => toggleComments(target.id)}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="animate-fadeup">
      {/* Immersive, dark social workspace. The surrounding app and top nav
          keep their light EventHub branding. */}
      <div className="relative overflow-hidden rounded-lg bg-feedcanvas p-3 tablet:p-4 desktop:p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-primary/15 to-transparent"
        />

        <header className="relative mb-4 flex flex-wrap items-end justify-between gap-3 px-1 desktop:mb-5">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brandviolet">
              Your feed
            </p>
            <h1 className="mt-0.5 truncate text-[26px] font-extrabold tracking-tight text-feedtext tablet:text-display">
              {greeting}
              {firstName ? `, ${firstName}` : ''}
            </h1>
          </div>
          <button
            type="button"
            aria-expanded={commentsOpen}
            aria-controls="home-comments"
            onClick={() => setCommentsOpen((open) => !open)}
            className="hidden shrink-0 items-center gap-2 rounded-pill border border-feedborder bg-feedraised/60 px-3.5 py-2 text-caption font-semibold text-feedmuted transition-colors duration-200 hover:border-primary/50 hover:text-feedtext wide:inline-flex"
          >
            <Message size={16} className="text-brandviolet" />
            <span>{commentsOpen ? 'Hide comments' : 'Show comments'}</span>
            <span className="rounded-pill bg-primary/20 px-1.5 text-[11px] font-bold text-brandviolet">
              {selectedCommentCount}
            </span>
            {commentsOpen ? <ArrowRight2 size={14} /> : <ArrowLeft2 size={14} />}
          </button>
        </header>

        {/* Left nav · centre media feed + collapsible comments rail */}
        <div className="relative grid grid-cols-1 gap-3 tablet:grid-cols-[68px_minmax(0,1fr)] tablet:gap-4 desktop:grid-cols-[200px_minmax(0,1fr)] desktop:gap-5 wide:grid-cols-[220px_minmax(0,1fr)]">
          {/* Compact vertical navigation (horizontal scroller on phones) */}
          <aside aria-label="Feed navigation" className="tablet:sticky tablet:top-4 tablet:self-start">
            <nav className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 pb-1 tablet:mx-0 tablet:flex-col tablet:gap-1 tablet:overflow-visible tablet:px-0 tablet:pb-0">
              {navItems.map((item) => (
                <FeedNavItem key={item.id} item={item} active={isNavItemActive(item)} onTab={setTab} />
              ))}
            </nav>
          </aside>

          {/* Centre media feed + comments rail */}
          <div className="flex min-w-0">
            <div className="min-w-0 flex-1 space-y-3 desktop:space-y-4">
              {/* Full-width For You / Following switch */}
              <div
                role="tablist"
                aria-label="Feed"
                className="relative grid grid-cols-2 rounded-md border border-feedborder bg-feedraised/60 p-1"
              >
                <span
                  aria-hidden="true"
                  className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-[10px] bg-primary transition-transform duration-300 ease-out ${
                    tab === 'following' ? 'translate-x-full' : 'translate-x-0'
                  }`}
                />
                {(
                  [
                    { value: 'foryou', label: 'For You' },
                    { value: 'following', label: 'Following' },
                  ] as const
                ).map((option) => {
                  const active = tab === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTab(option.value)}
                      className={`relative z-10 h-10 rounded-[10px] text-body font-bold transition-colors duration-200 ${
                        active ? 'text-white' : 'text-feedmuted hover:text-feedtext'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              <Composer autoOpen={composeOnMount} />
              {renderFeed()}
            </div>

            {/* Collapsible comments rail. Kept mounted so an unsent draft and
                media playback survive collapsing/expanding. */}
            <aside
              id="home-comments"
              ref={commentsRail}
              aria-label="Comments panel"
              aria-hidden={!commentsOpen}
              className={`hidden shrink-0 overflow-clip transition-[width,opacity,padding] duration-300 ease-out wide:block ${
                commentsOpen
                  ? 'w-[360px] pl-5 opacity-100'
                  : 'pointer-events-none w-0 pl-0 opacity-0'
              }`}
            >
              <div className="sticky top-4 w-[340px]">
                {selectedPostId ? (
                  <div className="h-[calc(100vh-140px)] overflow-hidden rounded-lg border border-feedborder bg-feedsurface shadow-dark">
                    <CommentsPanel
                      postId={selectedPostId}
                      tone="dark"
                      closeLabel="Collapse comments"
                      onClose={() => setCommentsOpen(false)}
                    />
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Fallback placeholder text strictly required by test contract */}
                    <div className="rounded-lg border border-border bg-surface p-4 shadow-card">
                      <p className="text-center text-body text-textmuted">
                        Select a post to read its comments.
                      </p>
                    </div>

                    {/* Upcoming for you */}
                    {nextEvent.data && (
                      <div className="rounded-base border border-border bg-surface p-4 shadow-card">
                        <p className="mb-2 text-section uppercase tracking-wider text-textmuted">
                          Upcoming for you
                        </p>
                        <Link
                          to={`/event/${nextEvent.data.id}`}
                          className="group block rounded-md bg-primary-6 p-3 transition-colors hover:bg-primary-10"
                        >
                          <p className="font-bold text-textprimary group-hover:text-primary">
                            {nextEvent.data.title}
                          </p>
                          <p className="mt-1 flex items-center gap-1.5 text-caption text-textmuted">
                            <Calendar1 size={14} className="shrink-0 text-primary" />
                            {formatDateCard(nextEvent.data.date)}
                          </p>
                        </Link>
                      </div>
                    )}

                    {/* Trending this week */}
                    {trendingEvents.length > 0 && (
                      <div className="rounded-base border border-border bg-surface p-4 shadow-card">
                        <div className="mb-3 flex items-center justify-between">
                          <h3 className="text-subtitle font-bold text-textprimary">
                            Trending this week
                          </h3>
                          <Link
                            to="/explore"
                            className="text-caption font-semibold text-primary hover:underline"
                          >
                            See all
                          </Link>
                        </div>
                        <div className="space-y-2.5">
                          {trendingEvents.map((evt) => (
                            <Link
                              key={evt.id}
                              to={`/event/${evt.id}`}
                              className="group flex items-start gap-2.5 rounded-md p-1.5 transition-colors hover:bg-neutralbg"
                            >
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-6 text-primary">
                                <Calendar1 size={16} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-caption font-bold text-textprimary group-hover:text-primary">
                                  {evt.title}
                                </span>
                                <span className="flex items-center gap-1 text-[11px] text-textmuted">
                                  <Location size={12} className="shrink-0" />
                                  <span className="truncate">{evt.venue}</span>
                                </span>
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Hosts to follow */}
                    <div className="rounded-base border border-border bg-surface p-4 shadow-card">
                      <h3 className="mb-3 text-subtitle font-bold text-textprimary">
                        Hosts to follow
                      </h3>
                      <SuggestedUsers limit={3} layout="list" showHeading={false} />
                    </div>
                  </div>
                )}
              </div>
            </aside>
          </div>
        </div>
      </div>

      {/* Overlay comments for tablet / phone and narrow desktops */}
      <Sheet open={sheetPostId !== null} onClose={() => setSheetPostId(null)}>
        {sheetPostId && <CommentsPanel postId={sheetPostId} className="h-[62vh]" />}
      </Sheet>
    </div>
  );
}

function FeedNavItem({
  item,
  active,
  onTab,
}: {
  item: FeedNavItem;
  active: boolean;
  onTab: (tab: FeedTab) => void;
}) {
  const ItemIcon = item.icon;
  const className = `group relative flex shrink-0 items-center gap-3 rounded-md px-3 py-2.5 text-body font-semibold transition-colors duration-200 tablet:justify-center tablet:px-0 desktop:justify-start desktop:px-3 ${
    active ? 'bg-white/10 text-feedtext' : 'text-feedmuted hover:bg-white/5 hover:text-feedtext'
  }`;

  const content = (
    <>
      {active && (
        <span
          aria-hidden="true"
          className="absolute left-0 top-1/2 hidden h-5 w-1 -translate-y-1/2 rounded-pill bg-primary tablet:block"
        />
      )}
      <ItemIcon
        size={20}
        variant={active ? 'Bold' : 'Linear'}
        className={`shrink-0 ${active ? 'text-brandviolet' : ''}`}
      />
      <span className="min-w-0 truncate tablet:hidden desktop:inline">{item.label}</span>
    </>
  );

  if (item.tab) {
    return (
      <button
        type="button"
        aria-pressed={active}
        onClick={() => onTab(item.tab as FeedTab)}
        className={className}
      >
        {content}
      </button>
    );
  }

  return (
    <Link
      to={item.to ?? '/home'}
      aria-current={active ? 'page' : undefined}
      className={className}
    >
      {content}
    </Link>
  );
}
