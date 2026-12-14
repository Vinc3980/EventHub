import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Star1, Trash } from 'iconsax-react';
import { Avatar, EmptyState, ErrorState, EventCard, Skeleton } from '../../components/ui';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { db } from '../../db/db';
import { useLive } from '../../db/live';
import { useSavedEvents } from '../../hooks/useSavedEvents';
import { authService, EventService } from '../../services';
import { Event, Post } from '../../models';
import { relativeStamp } from '../../lib/format';
import { seedVideoPoster } from '../../lib/videoPoster';

interface AuthorBrief {
  name: string;
  avatarUrl: string;
}

export default function SavedScreen() {
  const { uid, user } = useAuth();
  const { success, error: showError } = useToast();
  const { savedIds, isSaved, toggleSave } = useSavedEvents();
  const eventService = new EventService();
  const [retry, setRetry] = useState(0);
  const savedKey = savedIds.join(',');

  const savedPostIds = user?.savedPostIds ?? [];
  const savedPostKey = savedPostIds.join(',');

  const { data: events, loading, error } = useLive<Event[]>(
    async () => {
      const out: Event[] = [];
      for (const eventId of savedKey.split(',').filter((id) => id.length > 0)) {
        const ev = await eventService.getEvent(eventId);
        if (ev) out.push(ev);
      }
      return out;
    },
    [savedKey, retry],
  );

  const { data: savedPosts } = useLive<Post[]>(
    async () => {
      const ids = savedPostKey.split(',').filter((id) => id.length > 0);
      if (ids.length === 0) return [];
      const rows = await db.posts.bulkGet(ids);
      return rows
        .filter((row): row is NonNullable<typeof row> => Boolean(row))
        .map((row) => Post.fromMap(String(row.id), row));
    },
    [savedPostKey, retry],
  );

  const authors =
    useLive<Record<string, AuthorBrief>>(
      async () => {
        const rows = await db.users.toArray();
        const map: Record<string, AuthorBrief> = {};
        for (const row of rows) {
          map[String(row.uid ?? '')] = {
            name: String(row.name ?? 'Unknown'),
            avatarUrl: String(row.avatarUrl ?? ''),
          };
        }
        return map;
      },
      [retry],
    ).data ?? {};

  async function removeSavedPost(postId: string) {
    if (!uid) return;
    try {
      await authService.toggleSavePost(uid, postId);
      success('Removed from saved.');
    } catch (err) {
      showError(`Could not update saved posts: ${String(err)}`);
    }
  }

  if (error) {
    return <ErrorState title="Saved events could not be loaded." onRetry={() => setRetry((n) => n + 1)} />;
  }

  if (loading || events === undefined) {
    return (
      <div className="grid grid-cols-1 gap-4 tablet:grid-cols-2 desktop:grid-cols-3" aria-busy="true" aria-label="Loading saved events">
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const posts = savedPosts ?? [];

  if (events.length === 0 && posts.length === 0) {
    return (
      <EmptyState
        icon={<Star1 size={26} />}
        title="Nothing saved yet"
        body="Bookmark events and posts to find them here later."
      />
    );
  }

  return (
    <div className="animate-fadeup space-y-6">
      {posts.length > 0 && (
        <section aria-labelledby="saved-posts-heading">
          <div className="mb-3 flex items-center gap-2">
            <Bookmark size={18} className="text-primary" />
            <h2 id="saved-posts-heading" className="text-subtitle font-bold text-textprimary">
              Saved posts
            </h2>
            <span className="rounded-pill bg-primary-6 px-2 text-caption font-bold text-primary">
              {posts.length}
            </span>
          </div>
          <ul className="grid grid-cols-1 gap-3 tablet:grid-cols-2">
            {posts.map((post) => {
              const author = authors[post.authorId];
              const poster = post.isVideo ? seedVideoPoster(post.mediaUrl) : undefined;
              const thumbnail = post.isVideo ? poster : post.mediaUrl;
              return (
                <li
                  key={post.id}
                  className="flex items-stretch gap-3 rounded-base border border-border bg-surface p-2.5 shadow-card"
                >
                  <Link
                    to={`/home?post=${post.id}`}
                    className="flex min-w-0 flex-1 items-center gap-3"
                  >
                    <span className="h-16 w-16 shrink-0 overflow-hidden rounded-md bg-feedstage">
                      {thumbnail ? (
                        <img
                          src={thumbnail}
                          alt={post.text.trim().slice(0, 80) || 'Saved post'}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-feedmuted">
                          <Bookmark size={20} />
                        </span>
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5">
                        <Avatar
                          name={author?.name ?? 'Unknown'}
                          url={author?.avatarUrl}
                          size={18}
                        />
                        <span className="truncate text-caption font-bold text-textprimary">
                          {author?.name ?? 'Unknown'}
                        </span>
                      </span>
                      <span className="mt-1 line-clamp-2 block text-caption text-textmuted">
                        {post.text.trim() || 'Media post'}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-textmuted">
                        {relativeStamp(post.timestamp)}
                      </span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    aria-label="Remove saved post"
                    onClick={() => void removeSavedPost(post.id)}
                    className="flex w-9 shrink-0 items-center justify-center rounded-md text-textmuted transition-colors duration-200 hover:bg-dangerbg/40 hover:text-danger"
                  >
                    <Trash size={17} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {events.length > 0 && (
        <section aria-labelledby="saved-events-heading">
          <h2
            id="saved-events-heading"
            className="mb-3 text-subtitle font-bold text-textprimary"
          >
            Saved events
          </h2>
          <div className="grid grid-cols-1 gap-4 tablet:grid-cols-2 desktop:grid-cols-3">
            {events.map((ev) => (
              <EventCard
                key={ev.id}
                ev={ev}
                saved={isSaved(ev.id)}
                onSave={() => toggleSave(ev.id)}
                href={`/event/${ev.id}`}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
