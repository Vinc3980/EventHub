import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Message, Profile2User } from 'iconsax-react';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { useLive } from '../../db/live';
import { db } from '../../db/db';
import { Post, type Event } from '../../models';
import { postService } from '../../services/postService';
import { followService } from '../../services/followService';
import { AuthService } from '../../services/authService';
import { copyText, postLink, shareLink } from '../../lib/share';
import { useIsFollowing, useSocialStream } from '../../components/SocialData';
import { useSavedEvents } from '../../hooks/useSavedEvents';
import { CommentsPanel } from '../../components/feed/CommentsPanel';
import { PostFrame, PostFrameSkeleton } from '../../components/feed/PostFrame';
import { EventReportDialog } from '../../components/EventReportDialog';
import { Button, EmptyState, ErrorState, Sheet } from '../../components/ui';

interface AuthorBrief {
  uid: string;
  name: string;
  avatarUrl: string;
}

export default function PostDetailScreen() {
  const { postId = '' } = useParams<{ postId: string }>();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const { uid } = useAuth();
  const { success, error: showError } = useToast();
  const { savedIds, toggleSave } = useSavedEvents();
  const authService = useMemo(() => new AuthService(), []);

  const [retry, setRetry] = useState(0);
  const [commentsOpen, setCommentsOpen] = useState(search.get('comments') === '1');
  const [reportOpen, setReportOpen] = useState(false);

  const postSource = useMemo(
    () => (postId ? postService.postForViewer(postId, uid ?? undefined) : null),
    // `retry` intentionally rebuilds the source so the error state can reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [postId, uid, retry],
  );
  const postStream = useSocialStream<Post | null>(postSource, undefined);
  const post = postStream.data;
  const loading = post === undefined && !!postId && !postStream.error;
  const error = postStream.error;

  const author = useLive<AuthorBrief | null>(
    async () => {
      if (!post) return null;
      const row = await db.users.get(post.authorId);
      return {
        uid: post.authorId,
        name: String(row?.name ?? '').trim() || 'Unknown',
        avatarUrl: String(row?.avatarUrl ?? ''),
      };
    },
    [post?.authorId],
  ).data;

  const event = useLive<Event | null>(
    async () => {
      if (!post?.eventId) return null;
      const row = await db.events.get(post.eventId);
      if (!row) return null;
      return {
        id: String(row.id ?? post.eventId),
        title: String(row.title ?? ''),
        category: String(row.category ?? ''),
        date: row.date instanceof Date ? row.date : new Date(String(row.date ?? '')),
      } as Event;
    },
    [post?.eventId],
  ).data;

  const isOwn = Boolean(uid && post?.authorId === uid);
  const following = useIsFollowing(uid, post?.authorId);

  useEffect(() => {
    if (search.get('comments') === '1') setCommentsOpen(true);
  }, [search]);

  const postSaved = Boolean(post?.eventId && savedIds.includes(post.eventId));

  async function handleLike() {
    if (!post) return;
    if (!uid) {
      showError('Sign in to like posts.');
      return;
    }
    try {
      await postService.toggleLike(post.id, uid);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not update like.');
    }
  }

  async function handleFollow() {
    if (!post || !uid) {
      showError('Sign in to follow creators.');
      return;
    }
    try {
      await followService.toggleFollow(uid, post.authorId);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not update follow.');
    }
  }

  async function handleShare() {
    if (!post) return;
    const outcome = await shareLink({
      title: author?.name ? `${author.name} on EventHub` : 'Post on EventHub',
      text: post.text.trim() || 'Check out this post on EventHub.',
      url: postLink(post.id),
    });
    if (outcome === 'shared') success('Post shared.');
    else if (outcome === 'copied') success('Link copied.');
  }

  async function handleCopyLink() {
    if (!post) return;
    const ok = await copyText(postLink(post.id));
    if (ok) success('Link copied.');
    else showError('Could not copy link.');
  }

  async function handleHide() {
    if (!post || !uid) return;
    try {
      await authService.hidePost(uid, post.id);
      success('Post hidden.');
      navigate(-1);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not hide post.');
    }
  }

  const eventBrief = useMemo(() => {
    if (!post?.eventId || !event) return null;
    return {
      id: post.eventId,
      title: event.title || 'Event',
      category: event.category,
      date: event.date instanceof Date ? event.date : undefined,
    };
  }, [event, post?.eventId]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4" aria-busy="true" aria-label="Loading post">
        <PostFrameSkeleton />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Could not load this post." onRetry={() => setRetry((n) => n + 1)} />;
  }

  if (!post) {
    return (
      <EmptyState
        icon={<Message size={26} />}
        title="This post is unavailable"
        body="It may have been deleted, or you may not have permission to view it."
        action={
          <Button variant="secondary" onClick={() => navigate('/home')}>
            Go to feed
          </Button>
        }
      />
    );
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-6 xl:grid-cols-[minmax(0,1fr),380px]">
      <div className="min-w-0 space-y-4">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 text-body font-semibold text-textmuted transition-colors duration-200 hover:text-textprimary"
        >
          <ArrowLeft size={18} />
          Back
        </button>

        <PostFrame
          post={post}
          author={author ?? { name: 'Unknown', avatarUrl: '', uid: post.authorId }}
          event={eventBrief}
          liked={Boolean(uid && post.likeIds.includes(uid))}
          saved={postSaved}
          following={following}
          isOwn={isOwn}
          selected={commentsOpen}
          onLike={() => void handleLike()}
          onComment={() => setCommentsOpen((v) => !v)}
          onShare={() => void handleShare()}
          onSave={post.eventId ? () => void toggleSave(post.eventId as string) : undefined}
          onFollow={!isOwn && uid ? () => void handleFollow() : undefined}
          onCopyLink={() => void handleCopyLink()}
          onCopyEventLink={post.eventId ? () => {
            void copyText(`${window.location.origin}/event/${post.eventId}`).then((ok) => {
              if (ok) success('Event link copied.');
              else showError('Could not copy link.');
            });
          } : undefined}
          onReport={!isOwn ? () => {
            if (!uid) {
              showError('Sign in to report posts.');
              return;
            }
            setReportOpen(true);
          } : undefined}
          onHide={!isOwn && uid ? () => void handleHide() : undefined}
        />

        <div className="xl:hidden">
          <Sheet open={commentsOpen} onClose={() => setCommentsOpen(false)} title="Comments">
            <CommentsPanel postId={post.id} onClose={() => setCommentsOpen(false)} className="h-[70vh]" />
          </Sheet>
        </div>

        <div className="rounded-lg border border-border bg-surface p-4 shadow-card xl:hidden">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-subtitle text-textprimary">Comments</p>
              <p className="text-caption text-textmuted">Join the conversation on this post.</p>
            </div>
            <Button variant="secondary" size="sm" icon={<Message size={16} />} onClick={() => setCommentsOpen(true)}>
              Open
            </Button>
          </div>
        </div>

        {!uid && (
          <div className="rounded-lg border border-border bg-surface p-4 shadow-card">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-10 text-primary">
                <Profile2User size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-body font-semibold text-textprimary">Sign in to interact</p>
                <p className="text-caption text-textmuted">Like, comment, follow creators, and save posts.</p>
              </div>
              <Link to="/login" className="text-button font-semibold text-primary hover:underline">Sign in</Link>
            </div>
          </div>
        )}
      </div>

      <aside className="hidden min-h-0 xl:block">
        <div className="sticky top-24 overflow-hidden rounded-lg border border-border bg-surface shadow-card">
          {commentsOpen ? (
            <CommentsPanel postId={post.id} onClose={() => setCommentsOpen(false)} className="h-[min(70vh,720px)]" />
          ) : (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary-10 text-primary">
                <Message size={26} />
              </span>
              <p className="text-title font-extrabold text-textprimary">Comments</p>
              <p className="mt-2 text-body text-textmuted">Open the conversation for this post.</p>
              <Button className="mt-5" variant="secondary" onClick={() => setCommentsOpen(true)}>Show comments</Button>
            </div>
          )}
        </div>
      </aside>

      <EventReportDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        targetType="post"
        targetId={post.id}
      />
    </div>
  );
}
