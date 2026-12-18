import { liveQuery, type Observable } from 'dexie';
import { id } from '../lib/ids';
import { db } from '../db/db';
import { Post } from '../models';
import { canViewPost, filterVisiblePosts } from './socialAccess';
import { notificationService } from './notificationService';
import { POST_MEDIA_LIMITS, SUPPORTED_IMAGE_MIME_TYPES, SUPPORTED_VIDEO_MIME_TYPES } from '../lib/media';

const rowId = (row: Record<string, unknown>): string => String(row.id ?? '');

function hydrate(row: Record<string, unknown>): Post {
  return Post.fromMap(rowId(row), row);
}

function newestFirst(posts: Post[]): Post[] {
  return posts.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
}

async function displayName(uid: string): Promise<string> {
  const user = await db.users.get(uid);
  const name = user && typeof user.name === 'string' ? user.name.trim() : '';
  return name.length > 0 ? name : 'Someone';
}

function dataUrlMime(url: string): string {
  const match = /^data:([^;,]+)[;,]/i.exec(url);
  return match?.[1]?.toLowerCase() ?? '';
}

function approxDataUrlBytes(url: string): number {
  const comma = url.indexOf(',');
  if (comma < 0) return url.length;
  const base64 = url.slice(comma + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function validatePostForCreate(post: Post): void {
  const text = post.text.trim();
  const items = post.mediaItems ?? [];
  if (text.length === 0 && items.length === 0) {
    throw new Error('Add a caption or at least one media file before publishing.');
  }
  if (items.length > POST_MEDIA_LIMITS.maxFiles) {
    throw new Error(`You can upload up to ${POST_MEDIA_LIMITS.maxFiles} media files per post.`);
  }
  let total = 0;
  for (const item of items) {
    if (!item.url || item.url.trim().length === 0) throw new Error('A selected media file is invalid.');
    if (item.kind !== 'image' && item.kind !== 'video') throw new Error('Unsupported media type.');
    const mime = dataUrlMime(item.url);
    const supported = item.kind === 'image' ? SUPPORTED_IMAGE_MIME_TYPES.has(mime) : SUPPORTED_VIDEO_MIME_TYPES.has(mime);
    if (!supported) {
      throw new Error('Unsupported format. Use JPG, PNG, WebP images, or MP4/WebM videos.');
    }
    const bytes = approxDataUrlBytes(item.url);
    if (bytes <= 0) throw new Error('A selected media file is empty or corrupted.');
    const max = item.kind === 'video' ? POST_MEDIA_LIMITS.maxVideoBytes : POST_MEDIA_LIMITS.maxImageBytes;
    if (bytes > max * 1.1) { // small tolerance for base64 estimation
      throw new Error(item.kind === 'video'
        ? `A video exceeds the ${Math.round(POST_MEDIA_LIMITS.maxVideoBytes / 1_000_000)} MB limit.`
        : `An image exceeds the ${Math.round(POST_MEDIA_LIMITS.maxImageBytes / 1_000_000)} MB limit.`);
    }
    total += bytes;
  }
  if (total > POST_MEDIA_LIMITS.maxCombinedBytes * 1.1) {
    throw new Error(`Combined media exceeds the ${Math.round(POST_MEDIA_LIMITS.maxCombinedBytes / 1_000_000)} MB limit.`);
  }
}

export class PostService {
  async createPost(post: Post): Promise<string> {
    validatePostForCreate(post);
    const postId = id('post');
    await db.posts.put({ ...post.toMap(), id: postId });
    return postId;
  }

  postsForEvent(eventId: string, viewerUid?: string | null): Observable<Post[]> {
    return liveQuery(async () => {
      const rows = await db.posts.toArray();
      const posts = rows.filter((row) => row.eventId === eventId).map(hydrate);
      const visible = await filterVisiblePosts(posts, viewerUid);
      return newestFirst(visible);
    });
  }

  /** Every visible post in the feed, newest first. */
  feedPosts(viewerUid?: string | null): Observable<Post[]> {
    return liveQuery(async () => {
      const rows = await db.posts.toArray();
      const visible = await filterVisiblePosts(rows.map(hydrate), viewerUid);
      return newestFirst(visible);
    });
  }

  /** Posts written by anyone in `authorIds` (an empty list yields an empty feed). */
  feedPostsByAuthors(authorIds: string[], viewerUid?: string | null): Observable<Post[]> {
    const wanted = new Set(authorIds.filter((authorId) => authorId.length > 0));
    return liveQuery(async () => {
      if (wanted.size === 0) return [];
      const rows = await db.posts.toArray();
      const posts = rows
        .filter((row) => wanted.has(String(row.authorId ?? '')))
        .map(hydrate);
      const visible = await filterVisiblePosts(posts, viewerUid);
      return newestFirst(visible);
    });
  }

  /** Posts authored by a single profile, filtered to what the viewer may see. */
  postsByAuthor(authorId: string, viewerUid?: string | null): Observable<Post[]> {
    const wanted = authorId.trim();
    return liveQuery(async () => {
      if (wanted === '') return [];
      const rows = await db.posts.toArray();
      const posts = rows
        .filter((row) => String(row.authorId ?? '') === wanted)
        .map(hydrate);
      const visible = await filterVisiblePosts(posts, viewerUid);
      return newestFirst(visible);
    });
  }

  postById(postId: string): Observable<Post | null> {
    return liveQuery(async () => {
      const row = await db.posts.get(postId);
      return row ? hydrate(row) : null;
    });
  }

  /** Viewer-aware single post lookup: returns null when deleted or not visible. */
  postForViewer(postId: string, viewerUid?: string | null): Observable<Post | null> {
    return liveQuery(async () => {
      const row = await db.posts.get(postId);
      if (!row) return null;
      const post = hydrate(row);
      const allowed = await canViewPost(post, viewerUid);
      return allowed ? post : null;
    });
  }

  /**
   * Appends a trimmed comment and keeps `commentCount` in sync. Empty text is
   * ignored. Notifies the post author (unless commenting on their own post).
   */
  async addComment(postId: string, authorId: string, text: string): Promise<void> {
    const trimmed = text.trim();
    if (trimmed === '') return;
    const row = await db.posts.get(postId);
    if (!row) return;
    const post = hydrate(row);
    const comment = {
      id: id('cmt'),
      authorId,
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    post.comments = [...post.comments, comment];
    post.commentCount = post.comments.length;
    await db.posts.put({ ...post.toMap(), id: postId });

    if (post.authorId && post.authorId !== authorId) {
      const actorName = await displayName(authorId);
      const excerpt = trimmed.length > 100 ? `${trimmed.slice(0, 100)}...` : trimmed;
      await notificationService.saveLocal({
        uid: post.authorId,
        type: 'new_comment',
        title: 'New comment on your post',
        body: `${actorName} commented: ${excerpt}`,
        actorId: authorId,
        targetType: 'post',
        targetId: postId,
        postId,
        commentId: comment.id,
        referenceId: postId,
      });
    }
  }

  /**
   * Removes a comment. The caller passes the signed-in uid; only the comment's
   * author (or the post's author) may delete it. Resolves `false` when nothing
   * was removed so the UI can explain why.
   */
  async removeComment(postId: string, commentId: string, requesterId: string): Promise<boolean> {
    const row = await db.posts.get(postId);
    if (!row) return false;
    const post = hydrate(row);
    const target = post.comments.find((comment) => comment.id === commentId);
    if (!target) return false;
    if (target.authorId !== requesterId && post.authorId !== requesterId) return false;
    post.comments = post.comments.filter((comment) => comment.id !== commentId);
    post.commentCount = post.comments.length;
    await db.posts.put({ ...post.toMap(), id: postId });
    return true;
  }

  /**
   * Adds the uid to `likeIds`, or removes it when already present. Creates a
   * `post_like` notification only when the like is newly added by someone
   * other than the post author.
   */
  async toggleLike(postId: string, uid: string): Promise<void> {
    const row = await db.posts.get(postId);
    if (!row) return;
    const post = hydrate(row);
    const wasLiked = post.likeIds.includes(uid);
    post.likeIds = wasLiked
      ? post.likeIds.filter((likeId) => likeId !== uid)
      : [...post.likeIds, uid];
    await db.posts.put({ ...post.toMap(), id: postId });

    if (!wasLiked && post.authorId && post.authorId !== uid) {
      const actorName = await displayName(uid);
      await notificationService.saveLocal({
        uid: post.authorId,
        type: 'post_like',
        title: 'New like on your post',
        body: `${actorName} liked your post.`,
        actorId: uid,
        targetType: 'post',
        targetId: postId,
        postId,
        referenceId: postId,
      });
    }
  }

  async deletePost(postId: string): Promise<void> {
    await db.posts.delete(postId);
  }
}

export const postService = new PostService();
