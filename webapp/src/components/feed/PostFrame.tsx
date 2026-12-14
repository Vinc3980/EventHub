import { Link } from 'react-router-dom';
import { Heart, Message } from 'iconsax-react';
import { Avatar, Skeleton } from '../ui';
import { AppVideoPlayer } from '../media/AppVideoPlayer';
import { Post } from '../../models';
import { formatCount, relativeStamp } from '../../lib/format';
import { seedVideoPoster } from '../../lib/videoPoster';

export interface PostAuthor {
  name: string;
  avatarUrl: string;
}

export interface PostFrameProps {
  post: Post;
  author?: PostAuthor;
  eventTitle?: string;
  liked: boolean;
  selected?: boolean;
  onLike: (post: Post) => void;
  onComment: (post: Post) => void;
}

/**
 * One vertical post frame in the Home feed: author header → centred media →
 * caption → like/comment action row.
 */
export function PostFrame({
  post,
  author,
  eventTitle,
  liked,
  selected = false,
  onLike,
  onComment,
}: PostFrameProps) {
  const name = (author?.name ?? '').trim() || 'Unknown';
  const commentCount = post.comments.length;
  const poster = post.isVideo ? seedVideoPoster(post.mediaUrl) : undefined;

  return (
    <article className="overflow-hidden rounded-lg border border-feedborder bg-feedsurface shadow-dark">
      <div className="flex items-center gap-3 px-4 pt-4">
        <Avatar name={name} url={author?.avatarUrl} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-body font-bold text-feedtext">{name}</p>
          <div className="mt-0.5 flex min-w-0 items-center gap-2">
            {post.eventId && (
              <Link
                to={`/event/${post.eventId}`}
                className="max-w-[190px] shrink-0 truncate rounded-pill bg-primary/20 px-2 py-0.5 text-caption font-semibold text-brandviolet transition-colors duration-200 hover:bg-primary/30"
              >
                {eventTitle && eventTitle.trim().length > 0 ? eventTitle : 'View event'}
              </Link>
            )}
            <span className="shrink-0 text-caption text-feedmuted">
              {relativeStamp(post.timestamp)}
            </span>
          </div>
        </div>
      </div>

      {post.mediaUrl.length > 0 && (
        <div className="mt-3 flex min-h-0 items-center justify-center bg-feedstage">
          {post.isVideo ? (
            <AppVideoPlayer
              src={post.mediaUrl}
              poster={poster}
              className="max-h-[78vh] w-full"
              autoPlayMuted
              fit="contain"
              loop
            />
          ) : (
            <img
              className="block h-auto max-h-[78vh] w-full object-contain"
              src={post.mediaUrl}
              alt=""
              loading="lazy"
            />
          )}
        </div>
      )}

      {post.text.trim().length > 0 && (
        <p className="whitespace-pre-line px-4 pb-1 pt-3 text-body text-feedtext">{post.text}</p>
      )}

      <div className="flex items-center gap-1 px-2 py-2">
        <button
          type="button"
          aria-label={liked ? 'Unlike post' : 'Like post'}
          aria-pressed={liked}
          onClick={() => onLike(post)}
          className={`flex h-10 items-center gap-1.5 rounded-pill px-3 transition-colors duration-200 ${
            liked ? 'text-accent' : 'text-feedmuted hover:bg-white/10 hover:text-feedtext'
          }`}
        >
          <Heart size={20} variant={liked ? 'Bold' : 'Linear'} />
          <span className="text-caption font-semibold">{formatCount(post.likeIds.length)}</span>
        </button>
        <button
          type="button"
          aria-label="View comments"
          aria-pressed={selected}
          onClick={() => onComment(post)}
          className={`flex h-10 items-center gap-1.5 rounded-pill px-3 transition-colors duration-200 ${
            selected
              ? 'bg-white/10 text-feedtext'
              : 'text-feedmuted hover:bg-white/10 hover:text-feedtext'
          }`}
        >
          <Message size={20} variant={selected ? 'Bold' : 'Linear'} />
          <span className="text-caption font-semibold">{formatCount(commentCount)}</span>
        </button>
      </div>
    </article>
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
      <Skeleton className="mt-3 h-56 w-full !bg-white/10" />
      <div className="space-y-2 p-4">
        <Skeleton className="h-3 w-full !bg-white/10" />
        <Skeleton className="h-3 w-2/3 !bg-white/10" />
      </div>
    </div>
  );
}
