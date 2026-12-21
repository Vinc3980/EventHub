import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CloseSquare, Message, Send2, Trash } from 'iconsax-react';
import { Avatar, Button, EmptyState, ErrorState, Input, Skeleton } from '../ui';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { useLive } from '../../db/live';
import { db } from '../../db/db';
import { Post, type PostComment } from '../../models';
import { postService } from '../../services';
import { relativeStamp } from '../../lib/format';

interface AuthorBrief {
  name: string;
  avatarUrl: string;
}

/**
 * Comment panel for a single post — used both in the desktop right column and
 * inside the mobile `Sheet`. Self-contained: it streams the post, the author
 * directory and handles its own composer.
 *
 * `tone="dark"` matches the immersive feed rail; the default light tone keeps
 * the mobile Sheet consistent with the rest of the app.
 */
export function CommentsPanel({
  postId,
  onClose,
  className = 'h-full',
  tone = 'light',
  closeLabel = 'Close comments',
}: {
  postId: string;
  onClose?: () => void;
  className?: string;
  tone?: 'light' | 'dark';
  closeLabel?: string;
}) {
  const { uid } = useAuth();
  const { error: showError } = useToast();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const dark = tone === 'dark';

  const { data: post, loading, error } = useLive<Post | null>(
    () => postService.postById(postId),
    [postId, retry],
  );

  const directory =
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

  const comments: PostComment[] = post?.comments ?? [];
  const border = dark ? 'border-feedborder' : 'border-border';
  const heading = dark ? 'text-feedtext' : 'text-textprimary';
  const muted = dark ? 'text-feedmuted' : 'text-textmuted';
  const bubble = dark ? 'bg-feedraised' : 'bg-neutralbg';

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = draft.trim();
    if (trimmed === '' || busy) return;
    if (!uid) {
      showError('Sign in to join the conversation.');
      return;
    }
    setBusy(true);
    try {
      await postService.addComment(postId, uid, trimmed);
      setDraft('');
    } catch (err) {
      showError(`Could not post your comment: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove(commentId: string) {
    if (!uid) return;
    try {
      const removed = postService.removeComment(postId, commentId, uid);
      if (!(await removed)) showError('You can only delete your own comments.');
    } catch (err) {
      showError(`Could not delete comment: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return (
    <section className={`flex min-h-0 flex-col ${className}`} aria-label="Comments">
      <header className={`flex shrink-0 items-center justify-between gap-2 border-b px-4 py-3 ${border}`}>
        <h2 className={`min-w-0 truncate text-subtitle ${heading}`}>
          Comments <span className={`font-medium ${muted}`}>({comments.length})</span>
        </h2>
        {onClose && (
          <button
            type="button"
            aria-label={closeLabel}
            title={closeLabel}
            onClick={onClose}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-200 ${
              dark
                ? 'text-feedmuted hover:bg-white/10 hover:text-feedtext'
                : 'text-textprimary hover:bg-primary-6'
            }`}
          >
            <CloseSquare size={20} />
          </button>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3" data-comments-list="true">
        {error && (
          <div className={dark ? 'rounded-md bg-surface p-2' : ''}>
            <ErrorState
              title="Could not load comments."
              onRetry={() => setRetry((n) => n + 1)}
            />
          </div>
        )}

        {loading && (
          <div className="space-y-4" aria-busy="true" aria-label="Loading comments">
            {[0, 1, 2].map((n) => (
              <div key={n} className="flex items-start gap-2.5">
                <Skeleton
                  className={`h-8 w-8 shrink-0 ${dark ? '!bg-white/10' : ''}`}
                  radius="rounded-full"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className={`h-3 w-24 ${dark ? '!bg-white/10' : ''}`} />
                  <Skeleton className={`h-3 w-full ${dark ? '!bg-white/10' : ''}`} />
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && post === null && (
          dark ? (
            <div className="flex flex-col items-center px-2 py-10 text-center">
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/20 text-brandviolet">
                <Message size={24} />
              </span>
              <p className="text-subtitle text-feedtext">This post is unavailable.</p>
            </div>
          ) : (
            <EmptyState icon={<Message size={26} />} title="This post is unavailable." />
          )
        )}

        {!loading && post !== undefined && post !== null && comments.length === 0 && (
          dark ? (
            <div className="flex flex-col items-center px-2 py-8 text-center">
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/20 text-brandviolet">
                <Message size={24} />
              </span>
              <p className="text-subtitle text-feedtext">No comments yet.</p>
              <p className="mt-1 text-body text-feedmuted">Be the first to comment.</p>
            </div>
          ) : (
            <EmptyState
              icon={<Message size={26} />}
              title="No comments yet."
              body="Be the first to comment."
              className="py-8"
            />
          )
        )}

        {!loading && post !== undefined && post !== null && comments.length > 0 && (
          <ul className="space-y-4">
            {comments.map((comment) => {
              const author = directory[comment.authorId];
              const name = (author?.name ?? '').trim() || 'Unknown';
              const mine = comment.authorId === uid;
              return (
                <li key={comment.id} className="flex items-start gap-2.5">
                  <Link to={`/u/${comment.authorId}`} className="shrink-0" aria-label={`View ${name}'s profile`}>
                    <Avatar name={name} url={author?.avatarUrl} size={32} />
                  </Link>
                  <div className={`min-w-0 flex-1 rounded-base px-3 py-2 ${bubble}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <Link to={`/u/${comment.authorId}`} className={`min-w-0 truncate text-caption font-bold ${heading} hover:underline`}>
                        {name}
                      </Link>
                      <span className={`shrink-0 text-caption ${muted}`}>
                        {relativeStamp(comment.createdAt)}
                      </span>
                    </div>
                    <p className={`whitespace-pre-line break-words text-body ${heading}`}>
                      {comment.text}
                    </p>
                  </div>
                  {mine && (
                    <button
                      type="button"
                      aria-label="Delete comment"
                      title="Delete comment"
                      onClick={() => void remove(comment.id)}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors duration-200 ${
                        dark
                          ? 'text-feedmuted hover:bg-danger/20 hover:text-danger'
                          : 'text-textmuted hover:bg-dangerbg hover:text-danger'
                      }`}
                    >
                      <Trash size={16} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <form
        onSubmit={submit}
        className={`flex shrink-0 items-stretch gap-2 border-t px-3 py-3 ${border}`}
      >
        {dark ? (
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Write a comment…"
            aria-label="Write a comment"
            data-comment-input="true"
            disabled={busy || post === null}
            className="h-11 min-w-0 flex-1 rounded-md border border-feedborder bg-feedraised px-3.5 text-body text-feedtext placeholder:text-feedmuted transition-colors duration-200 focus:border-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          />
        ) : (
          <Input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Write a comment…"
            aria-label="Write a comment"
            data-comment-input="true"
            disabled={busy || post === null}
          />
        )}
        <Button
          type="submit"
          size="md"
          icon={<Send2 size={18} />}
          disabled={draft.trim().length === 0}
          loading={busy}
        >
          Post
        </Button>
      </form>
    </section>
  );
}

