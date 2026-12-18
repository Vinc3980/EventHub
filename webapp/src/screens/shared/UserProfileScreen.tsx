import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Calendar, Edit2, Lock1, Message, More, Profile2User } from 'iconsax-react';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { AuthService } from '../../services/authService';
import { chatService } from '../../services/chatService';
import { EmptyState, Skeleton } from '../../components/ui';
import {
  SocialFollowButton,
  SocialProfileAvatar,
  SocialProfileBanner,
  SocialRatingRow,
  SocialStatCard,
  SocialVerifiedBadge,
} from '../../components/SocialProfile';
import {
  useIsFollowing,
  useOrganizerReviews,
  useOwnedEvents,
  useProfilePosts,
  useUserRow,
} from '../../components/SocialData';
import type { Post } from '../../models';

function canMessageTarget(
  viewerUid: string | null | undefined,
  targetUid: string,
  permission: string | undefined,
  viewerFollowsTarget: boolean,
): boolean {
  if (!viewerUid || viewerUid === targetUid) return false;
  if (permission === 'nobody') return false;
  if (permission === 'followers') return viewerFollowsTarget;
  return true;
}

export default function UserProfileScreen() {
  const { uid: target } = useParams<{ uid: string }>();
  const { uid: me, user } = useAuth();
  const navigate = useNavigate();
  const { toast, error: showError } = useToast();
  const authService = useMemo(() => new AuthService(), []);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busyMessage, setBusyMessage] = useState(false);

  const targetUser = useUserRow(target);
  const { data: events } = useOwnedEvents(target);
  const { data: posts } = useProfilePosts(target, me);
  const { data: reviews } = useOrganizerReviews(target);
  const viewerFollowsTarget = useIsFollowing(me, target);

  const rating = useMemo(() => {
    const list = reviews ?? [];
    if (list.length === 0) return { avg: 0, count: 0 };
    const total = list.reduce((sum, review) => sum + review.rating, 0);
    return { avg: total / list.length, count: list.length };
  }, [reviews]);

  const isSelf = Boolean(target && me === target);
  const blockedByMe = (user?.blockedUids ?? []).includes(target ?? '');
  const blockedMe = Array.isArray(targetUser?.blockedUids) && target ? targetUser.blockedUids.includes(me ?? '') : false;
  const blockedEither = blockedByMe || blockedMe;
  const suspended = targetUser?.suspended === true;
  const isPrivate = targetUser?.profileVisibility === 'followers';
  const canViewPrivateContent = isSelf || viewerFollowsTarget;

  const publishedEvents = (events ?? []).filter((event) => event.status === 'published').length;
  const postCount = (posts ?? []).length;

  async function toggleBlock() {
    if (!me || !target) return;
    const name = targetUser?.name || 'this user';
    try {
      if (blockedByMe) {
        await authService.unblockUser(me, target);
      } else {
        await authService.blockUser(me, target);
      }
      setMenuOpen(false);
      toast(`${name} ${blockedByMe ? 'unblocked' : 'blocked'}.`);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not update block status.');
    }
  }

  async function handleMessage() {
    if (!me || !target || !targetUser) return;
    if (!canMessageTarget(me, target, targetUser.messagePermission, viewerFollowsTarget)) {
      showError('Messaging is not available for this account.');
      return;
    }
    setBusyMessage(true);
    try {
      const chatId = await chatService.ensureDirectChat(me, target);
      navigate(`/chats/${chatId}`);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not open conversation.');
    } finally {
      setBusyMessage(false);
    }
  }

  if (targetUser === undefined) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading profile">
        <Skeleton className="h-[180px] w-full" />
        <Skeleton radius="rounded-full" className="mx-auto h-24 w-24" />
        <Skeleton className="mx-auto h-5 w-40" />
        <Skeleton className="mx-auto h-4 w-56" />
        <div className="grid grid-cols-3 gap-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
    );
  }

  if (targetUser === null || !target) {
    return <EmptyState title="Profile not found." body="This account may have been removed." />;
  }

  if (suspended || blockedEither) {
    return (
      <EmptyState
        icon={<Profile2User size={26} />}
        title="This profile is unavailable"
        body={blockedByMe ? 'You have blocked this account.' : 'This account is not available right now.'}
        action={blockedByMe ? (
          <button type="button" onClick={() => void toggleBlock()} className="text-button font-semibold text-primary hover:underline">
            Unblock
          </button>
        ) : undefined}
      />
    );
  }

  const name = targetUser.name || 'User';
  const username = targetUser.username?.trim();
  const canMessage = canMessageTarget(me, target, targetUser.messagePermission, viewerFollowsTarget);
  const showRestricted = isPrivate && !canViewPrivateContent;

  return (
    <div className="animate-fadeup">
      <div className="-mx-4 -mt-4 tablet:-mx-6">
        <div className="relative">
          <SocialProfileBanner url={targetUser.bannerUrl} className="h-[180px] tablet:h-[240px]" />
          {isSelf ? (
            <Link
              to="/settings/account"
              aria-label="Edit profile"
              title="Edit profile"
              className="absolute right-4 top-4 inline-flex h-10 items-center gap-2 rounded-full border border-white/40 bg-white/15 px-4 text-caption font-semibold text-white backdrop-blur transition-colors duration-200 hover:bg-white/25"
            >
              <Edit2 size={16} />
              <span className="hidden sm:inline">Edit profile</span>
            </Link>
          ) : (
            <>
              <div className="absolute right-4 top-4 flex gap-2">
                <button
                  type="button"
                  aria-label="More"
                  title="More"
                  onClick={() => setMenuOpen((open) => !open)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/40 bg-white/15 text-white backdrop-blur transition-colors duration-200 hover:bg-white/25"
                >
                  <More size={20} />
                </button>
              </div>
              {menuOpen && (
                <>
                  <button type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)} className="fixed inset-0 z-10 cursor-default" />
                  <div className="absolute right-4 top-16 z-20 w-44 animate-fadeup rounded-base border border-border bg-surface py-1 shadow-card">
                    <button
                      type="button"
                      onClick={() => void toggleBlock()}
                      className="w-full px-4 py-2.5 text-left text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-neutralbg"
                    >
                      {blockedByMe ? 'Unblock' : 'Block'}
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>

      <div className="relative -mt-12">
        <SocialProfileAvatar name={name} url={targetUser.avatarUrl} />
      </div>

      <div className="mt-3 px-6 text-center">
        <div className="flex items-center justify-center gap-1.5">
          <h2 className="min-w-0 truncate text-display text-textprimary">{name}</h2>
          {targetUser.verified && <SocialVerifiedBadge />}
        </div>
        {username ? <p className="mt-1 text-caption text-textmuted">@{username}</p> : null}

        {targetUser.bio.trim().length > 0 && (
          <p className="mt-3 whitespace-pre-line text-body text-textprimary">{targetUser.bio}</p>
        )}

        <div className="mt-3">
          <SocialRatingRow avg={rating.avg} count={rating.count} />
        </div>

        {!isSelf && (
          <div className="mx-auto mt-4 flex max-w-sm items-center gap-2">
            <SocialFollowButton targetUserId={target} fullWidth />
            {canMessage && (
              <button
                type="button"
                disabled={busyMessage}
                onClick={() => void handleMessage()}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-base border border-border bg-surface px-4 text-button font-bold text-textprimary transition-colors duration-200 hover:bg-neutralbg disabled:cursor-not-allowed"
              >
                <Message size={18} />
                <span>Message</span>
              </button>
            )}
          </div>
        )}
      </div>

      <div className="mt-6 grid grid-cols-3 gap-2 px-2 sm:px-5">
        <SocialStatCard label="Posts" value={postCount} />
        <Link to={`/u/${target}/followers`} className="min-w-0 flex-1">
          <div className="w-full rounded-base bg-primary-6 px-2 py-3 text-center transition-colors duration-200 hover:bg-primary-10">
            <p className="truncate text-title font-extrabold text-textprimary">{targetUser.followers ?? 0}</p>
            <p className="mt-0.5 truncate text-caption text-textmuted">Followers</p>
          </div>
        </Link>
        <Link to={`/u/${target}/following`} className="min-w-0 flex-1">
          <div className="w-full rounded-base bg-primary-6 px-2 py-3 text-center transition-colors duration-200 hover:bg-primary-10">
            <p className="truncate text-title font-extrabold text-textprimary">{targetUser.following ?? 0}</p>
            <p className="mt-0.5 truncate text-caption text-textmuted">Following</p>
          </div>
        </Link>
      </div>

      {showRestricted ? (
        <div className="mt-8 px-4">
          <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-surface px-6 py-10 text-center shadow-card">
            <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary-10 text-primary">
              <Lock1 size={26} />
            </span>
            <h3 className="text-title font-extrabold text-textprimary">This account is private</h3>
            <p className="mt-2 text-body text-textmuted">Follow this account to see their posts and activity.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-8 flex items-center justify-between px-1">
            <h3 className="text-title text-textprimary">Posts</h3>
            <span className="text-caption text-textmuted">{postCount} published</span>
          </div>

          {posts === undefined ? (
            <div className="mt-3 grid grid-cols-3 gap-[3px]" aria-busy="true" aria-label="Loading posts">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <Skeleton key={n} className="aspect-square w-full" />
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="mt-3">
              <EmptyState icon={<Calendar size={26} />} title="No posts yet" body={isSelf ? 'Posts you publish will appear here.' : 'This user has not published any posts yet.'} />
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {posts.map((post) => (
                <ProfilePostTile key={post.id} post={post} />
              ))}
            </div>
          )}

          {events && events.length > 0 && (
            <>
              <div className="mt-10 flex items-center justify-between px-1">
                <h3 className="text-title text-textprimary">Events</h3>
                <span className="text-caption text-textmuted">{publishedEvents} published</span>
              </div>
              <div className="mt-3 space-y-2">
                {events.slice(0, 6).map((event) => (
                  <Link
                    key={event.id}
                    to={`/event/${event.id}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3 shadow-card transition-colors duration-200 hover:bg-neutralbg"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-body font-semibold text-textprimary">{event.title}</p>
                      <p className="truncate text-caption text-textmuted">{event.venue || event.category}</p>
                    </div>
                    <span className="shrink-0 text-caption font-semibold text-primary">View</span>
                  </Link>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function ProfilePostTile({ post }: { post: Post }) {
  const navigate = useNavigate();
  const hasMedia = post.mediaUrl.trim().length > 0;
  const caption = post.text.trim();
  return (
    <button
      type="button"
      onClick={() => navigate(`/post/${post.id}`)}
      className="group overflow-hidden rounded-lg border border-border bg-surface text-left shadow-card transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-float"
    >
      <div className="relative aspect-square bg-neutralbg">
        {hasMedia ? (
          <img
            src={post.mediaUrl}
            alt={caption ? caption.slice(0, 120) : 'Post media'}
            className="h-full w-full object-cover"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        ) : (
          <div className="flex h-full items-center justify-center p-4">
            <p className="line-clamp-5 text-caption text-textmuted">{caption || 'Post'}</p>
          </div>
        )}
        {post.isVideo && (
          <span className="absolute right-2 top-2 rounded-md bg-black/60 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
            Video
          </span>
        )}
        {post.mediaUrls.length > 1 && (
          <span className="absolute left-2 top-2 rounded-md bg-black/60 px-2 py-1 text-[10px] font-bold text-white">
            1/{post.mediaUrls.length}
          </span>
        )}
      </div>
      <div className="p-3">
        <p className="line-clamp-2 min-h-[2.5rem] text-caption text-textprimary">
          {caption || 'View post'}
        </p>
        <p className="mt-2 text-[11px] text-textmuted">
          {post.likeIds.length} likes · {post.commentCount} comments
        </p>
        <p className="mt-1 text-[11px] text-textmuted">
          {new Date(post.timestamp).toLocaleDateString()}{post.eventId ? ' · Linked to event' : ''}
        </p>
      </div>
    </button>
  );
}
