import { memo, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import {
  Bookmark,
  DocumentCopy,
  EyeSlash,
  Flag,
  Heart,
  Link1,
  Message,
  More,
  Profile,
  Send2,
  UserAdd,
  UserTick,
} from 'iconsax-react';
import { Avatar, Skeleton } from '../ui';
import { PostMedia } from './PostMedia';
import { Post } from '../../models';
import { formatCount, formatDateCard, relativeStamp } from '../../lib/format';

export interface PostAuthor {
  /** Present for real profiles; used for the follow action and profile link. */
  uid?: string;
  name: string;
  avatarUrl: string;
}

export interface PostEventBrief {
  id: string;
  title: string;
  category?: string;
  date?: Date;
}

export interface PostFrameProps {
  post: Post;
  author?: PostAuthor;
  /** Event linked to the post, for the category/date/event link row. */
  event?: PostEventBrief | null;
  /** Legacy title-only prop, kept for callers that do not pass `event`. */
  eventTitle?: string;
  liked: boolean;
  saved?: boolean;
  /** Whether the signed-in viewer follows the post's creator. */
  following?: boolean;
  /** True when the viewer wrote the post (hides the follow action). */
  isOwn?: boolean;
  /** True when this post is the active comments target. */
  selected?: boolean;
  /** Emphasised after arriving from a shared post link. */
  highlighted?: boolean;
  onLike: (post: Post) => void;
  onComment: (post: Post) => void;
  onShare?: (post: Post) => void;
  onSave?: (post: Post) => void;
  onFollow?: (creatorId: string) => void;
  onCopyLink?: (post: Post) => void;
  onCopyEventLink?: (eventId: string) => void;
  onReport?: (post: Post) => void;
  onHide?: (post: Post) => void;
}

/**
 * One vertical post frame in the Home feed: creator header → media with a
 * vertical action rail → caption. Every control maps to a real backend action.
 * Memoised because the feed re-renders on selection/comment state changes that
 * do not affect most posts.
 */
export const PostFrame = memo(function PostFrame({
  post,
  author,
  event = null,
  eventTitle,
  liked,
  saved = false,
  following = false,
  isOwn = false,
  selected = false,
  highlighted = false,
  onLike,
  onComment,
  onShare,
  onSave,
  onFollow,
  onCopyLink,
  onCopyEventLink,
  onReport,
  onHide,
}: PostFrameProps) {
  const name = (author?.name ?? '').trim() || 'Unknown';
  const commentCount = post.comments.length;
  const creatorId = author?.uid ?? post.authorId;
  const canFollow = Boolean(onFollow) && !isOwn && creatorId.length > 0;
  const title = event?.title ?? eventTitle ?? '';
  const mediaAlt = post.text.trim()
    ? post.text.trim().slice(0, 140)
    : title
      ? `${title} — event photo`
      : `Post by ${name}`;

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const inRouter = useInRouterContext();

  useEffect(() => {
    if (!menuOpen) return;
    function handlePointer(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const actions: ReactNode = (
    <>
      <RailAction
        label={liked ? 'Unlike post' : 'Like post'}
        countLabel={`${formatCount(post.likeIds.length)} ${
          post.likeIds.length === 1 ? 'like' : 'likes'
        }`}
        active={liked}
        pressed={liked}
        count={formatCount(post.likeIds.length)}
        onClick={() => onLike(post)}
      >
        <Heart size={20} variant={liked ? 'Bold' : 'Linear'} />
      </RailAction>
      <RailAction
        label="View comments"
        countLabel={`${formatCount(commentCount)} ${commentCount === 1 ? 'comment' : 'comments'}`}
        active={selected}
        pressed={selected}
        count={formatCount(commentCount)}
        onClick={() => onComment(post)}
      >
        <Message size={20} variant={selected ? 'Bold' : 'Linear'} />
      </RailAction>
      {onShare && (
        <RailAction label="Share post" onClick={() => onShare(post)}>
          <Send2 size={20} />
        </RailAction>
      )}
      {onSave && (
        <RailAction
          label={saved ? 'Remove saved post' : 'Save post'}
          active={saved}
          pressed={saved}
          onClick={() => onSave(post)}
        >
          <Bookmark size={20} variant={saved ? 'Bold' : 'Linear'} />
        </RailAction>
      )}
      {canFollow && (
        <RailAction
          label={following ? 'Unfollow creator' : 'Follow creator'}
          active={following}
          pressed={following}
          onClick={() => onFollow?.(creatorId)}
        >
          {following ? <UserTick size={20} /> : <UserAdd size={20} />}
        </RailAction>
      )}
      <div className="relative" ref={menuRef}>
        <RailAction
          label="More actions"
          active={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          ariaExpanded={menuOpen}
        >
          <More size={20} />
        </RailAction>
        {menuOpen && (
          <div
            role="menu"
            aria-label="Post actions"
            className={`animate-scalein absolute right-11 z-20 w-52 origin-top-right overflow-hidden rounded-md border border-feedborder bg-feedsurface py-1 shadow-dark ${
              post.mediaUrl.length > 0 ? 'top-0' : 'bottom-10'
            }`}
          >
            {onCopyLink && (
              <MenuItem
                icon={<Link1 size={16} />}
                onClick={() => {
                  setMenuOpen(false);
                  onCopyLink(post);
                }}
              >
                Copy link
              </MenuItem>
            )}
            {onCopyEventLink && event && (
              <MenuItem
                icon={<DocumentCopy size={16} />}
                onClick={() => {
                  setMenuOpen(false);
                  onCopyEventLink(event.id);
                }}
              >
                Copy event link
              </MenuItem>
            )}
            {onSave && (
              <MenuItem
                icon={<Bookmark size={16} />}
                onClick={() => {
                  setMenuOpen(false);
                  onSave(post);
                }}
              >
                {saved ? 'Remove from saved' : 'Save post'}
              </MenuItem>
            )}
            {onReport && (
              <MenuItem
                icon={<Flag size={16} />}
                onClick={() => {
                  setMenuOpen(false);
                  onReport(post);
                }}
              >
                Report post
              </MenuItem>
            )}
            {onHide && (
              <MenuItem
                icon={<EyeSlash size={16} />}
                onClick={() => {
                  setMenuOpen(false);
                  onHide(post);
                }}
              >
                Hide post
              </MenuItem>
            )}
            {creatorId && inRouter && (
              <Link
                to={`/u/${creatorId}`}
                role="menuitem"
                className="flex min-h-10 items-center gap-2.5 px-3 text-caption font-semibold text-feedtext transition-colors duration-200 hover:bg-white/10"
                onClick={() => setMenuOpen(false)}
              >
                <Profile size={16} className="shrink-0 text-feedmuted" />
                View creator profile
              </Link>
            )}
          </div>
        )}
      </div>
    </>
  );

  return (
    <article
      id={`post-${post.id}`}
      data-post-id={post.id}
      data-selected={selected || undefined}
      className={`motion-feed-item relative overflow-hidden rounded-lg border bg-feedsurface shadow-dark transition-[border-color,box-shadow] duration-200 ${
        highlighted
          ? 'border-brandviolet ring-2 ring-brandviolet/60'
          : selected
            ? 'border-brandviolet/55'
            : 'border-feedborder'
      }`}
    >
      {selected && !highlighted && (
        <span
          aria-hidden="true"
          className="absolute inset-y-3 left-0 z-10 w-[3px] rounded-pill bg-brandviolet"
        />
      )}
      <div className="flex items-center gap-3 px-4 pt-4">
        {inRouter ? (
          <Link to={`/u/${creatorId}`} className="shrink-0" aria-label={`View ${name}'s profile`}>
            <Avatar name={name} url={author?.avatarUrl} size={40} />
          </Link>
        ) : (
          <span className="shrink-0">
            <Avatar name={name} url={author?.avatarUrl} size={40} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {inRouter ? (
              <Link
                to={`/u/${creatorId}`}
                className="truncate text-body font-bold text-feedtext transition-colors duration-200 hover:text-brandviolet"
              >
                {name}
              </Link>
            ) : (
              <span className="truncate text-body font-bold text-feedtext">{name}</span>
            )}
            {canFollow && (
              <button
                type="button"
                aria-label={following ? `Following ${name}` : `Follow ${name}`}
                aria-pressed={following}
                onClick={() => onFollow?.(creatorId)}
                className={`inline-flex h-7 min-w-[76px] shrink-0 items-center justify-center gap-1 rounded-pill border px-2 text-[11px] font-bold transition-colors duration-200 ${
                  following
                    ? 'border-feedborder bg-transparent text-feedmuted hover:border-brandviolet/60 hover:text-brandviolet'
                    : 'border-transparent bg-primary text-white hover:bg-primary/90'
                }`}
              >
                {following ? <UserTick size={13} /> : <UserAdd size={13} />}
                <span>{following ? 'Following' : 'Follow'}</span>
              </button>
            )}
          </div>
          <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            {post.eventId &&
              (inRouter ? (
                <Link
                  to={`/event/${post.eventId}`}
                  className="max-w-[190px] shrink-0 truncate rounded-pill bg-primary/20 px-2 py-0.5 text-caption font-semibold text-brandvioletsoft transition-colors duration-200 hover:bg-primary/30"
                >
                  {title.trim().length > 0 ? title : 'View event'}
                </Link>
              ) : (
                <span className="max-w-[190px] shrink-0 truncate rounded-pill bg-primary/20 px-2 py-0.5 text-caption font-semibold text-brandvioletsoft">
                  {title.trim().length > 0 ? title : 'Event'}
                </span>
              ))}
            {event?.category && (
              <span className="shrink-0 rounded-pill bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-feedmuted">
                {event.category}
              </span>
            )}
            {event?.date && (
              <span className="shrink-0 text-[11px] font-semibold text-feedmuted">
                {formatDateCard(event.date)}
              </span>
            )}
            <span className="shrink-0 text-caption text-feedmuted">
              {relativeStamp(post.timestamp)}
            </span>
          </div>
        </div>
      </div>

      {post.mediaUrl.length > 0 ? (
        <div className="mt-3 flex items-stretch gap-1 bg-feedstage">
          <div className="flex min-w-0 flex-1 items-center justify-center">
            <PostMedia post={post} alt={mediaAlt} />
          </div>
          <div
            role="group"
            aria-label="Post actions"
            className="flex w-12 shrink-0 flex-col items-center justify-center gap-0.5 px-0.5 py-2"
          >
            {actions}
          </div>
        </div>
      ) : (
        <div
          role="group"
          aria-label="Post actions"
          className="mt-2 flex items-center gap-0.5 px-2"
        >
          {actions}
        </div>
      )}

      {post.text.trim().length > 0 && (
        <p className="whitespace-pre-line px-4 pb-3 pt-2 text-body text-feedtext">{post.text}</p>
      )}
    </article>
  );
});

function RailAction({
  label,
  active = false,
  pressed,
  count,
  countLabel,
  onClick,
  ariaExpanded,
  children,
}: {
  label: string;
  active?: boolean;
  /** Set for toggle actions only; omitted for plain actions like Share. */
  pressed?: boolean;
  count?: string;
  /** Spoken form of the visible count, e.g. "3 comments". */
  countLabel?: string;
  onClick: () => void;
  ariaExpanded?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={countLabel ? `${label}, ${countLabel}` : label}
      aria-pressed={pressed}
      aria-expanded={ariaExpanded}
      onClick={onClick}
      className={`flex w-11 flex-col items-center justify-center gap-0.5 rounded-md py-1.5 transition-colors duration-200 active:scale-95 ${
        active
          ? 'eh-action-active text-brandviolet'
          : 'text-feedmuted hover:bg-white/10 hover:text-feedtext'
      }`}
    >
      <span className="shrink-0">{children}</span>
      {count !== undefined && (
        <span className="text-[10px] font-semibold leading-none">{count}</span>
      )}
    </button>
  );
}

function MenuItem({
  icon,
  onClick,
  children,
}: {
  icon: ReactNode;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex min-h-10 w-full items-center gap-2.5 px-3 text-left text-caption font-semibold text-feedtext transition-colors duration-200 hover:bg-white/10"
    >
      <span className="shrink-0 text-feedmuted">{icon}</span>
      {children}
    </button>
  );
}

/** Loading placeholder shaped like a PostFrame. */
export function PostFrameSkeleton() {
  return (
    <div
      className="overflow-hidden rounded-lg border border-feedborder bg-feedsurface shadow-dark"
      aria-hidden="true"
    >
      <div className="flex items-center gap-3 px-4 pt-4">
        <Skeleton className="h-10 w-10 shrink-0 !bg-white/10" radius="rounded-full" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-3.5 w-32 !bg-white/10" />
          <Skeleton className="h-3 w-20 !bg-white/10" />
        </div>
      </div>
      <div className="mt-3 flex items-stretch gap-1">
        <Skeleton className="h-56 flex-1 !bg-white/10" />
        <div className="flex w-12 shrink-0 flex-col items-center gap-2 py-2">
          <Skeleton className="h-6 w-6 !bg-white/10" radius="rounded-full" />
          <Skeleton className="h-6 w-6 !bg-white/10" radius="rounded-full" />
          <Skeleton className="h-6 w-6 !bg-white/10" radius="rounded-full" />
        </div>
      </div>
      <div className="space-y-2 p-4">
        <Skeleton className="h-3 w-full !bg-white/10" />
        <Skeleton className="h-3 w-2/3 !bg-white/10" />
      </div>
    </div>
  );
}
