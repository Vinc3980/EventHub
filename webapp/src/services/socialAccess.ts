/**
 * Centralised privacy / visibility rules for profiles, posts and direct
 * messaging. Every service and screen that renders or routes to another
 * account's content goes through these helpers so blocking, suspension,
 * follower-only profiles and message permissions stay consistent.
 */
import { db } from '../db/db';
import { Post } from '../models';

type Row = Record<string, unknown>;

const asStrings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];

export function isBlockedEitherWay(
  viewer: Row | null | undefined,
  target: Row | null | undefined,
): boolean {
  if (!viewer || !target) return false;
  const viewerBlocks = asStrings(viewer.blockedUids);
  const targetBlocks = asStrings(target.blockedUids);
  const viewerUid = String(viewer.uid ?? '');
  const targetUid = String(target.uid ?? '');
  return (
    (targetUid.length > 0 && viewerBlocks.includes(targetUid)) ||
    (viewerUid.length > 0 && targetBlocks.includes(viewerUid))
  );
}

export function isSuspendedRow(user: Row | null | undefined): boolean {
  return user?.suspended === true;
}

export async function isFollowing(
  followerId: string | null | undefined,
  targetUserId: string | null | undefined,
): Promise<boolean> {
  if (!followerId || !targetUserId || followerId === targetUserId) return false;
  const rows = await db.follows.toArray();
  return rows.some(
    (row) => row.followerId === followerId && row.followingId === targetUserId,
  );
}

/** Profile visibility: public, followers-only (for followers/self), blocked or suspended. */
export function canViewProfileRow(
  target: Row | null | undefined,
  viewer: Row | null | undefined,
  viewerUid: string | null | undefined,
  following: boolean,
): boolean {
  if (!target) return false;
  if (isSuspendedRow(target)) return false;
  const targetUid = String(target.uid ?? '');
  if (viewerUid && viewerUid === targetUid) return true;
  if (isBlockedEitherWay(viewer, target)) return false;
  if (target.profileVisibility === 'followers') {
    return Boolean(viewerUid && following);
  }
  return true;
}

/**
 * Post visibility. Missing author rows are legacy posts and remain public.
 * Private posts are author-only; follower posts require a follow edge.
 */
export function canViewPostRow(
  post: Post,
  author: Row | null | undefined,
  viewerUid: string | null | undefined,
  viewer: Row | null | undefined,
  following: boolean,
): boolean {
  const authorUid = post.authorId;
  const isOwn = Boolean(viewerUid && viewerUid === authorUid);
  if (post.visibility === 'private') return isOwn;
  if (author == null) return post.visibility === 'public' || isOwn;
  if (isSuspendedRow(author)) return false;
  if (isOwn) return true;
  if (isBlockedEitherWay(viewer, author)) return false;
  if (post.visibility === 'followers') {
    if (!viewerUid || !following) return false;
  } else if (post.visibility === 'public') {
    if (author.profileVisibility === 'followers' && !(viewerUid && following)) {
      return false;
    }
  }
  return true;
}

/**
 * Direct message permission. `followers` means the viewer must follow the
 * target account. Self, blocked and suspended accounts cannot be messaged.
 */
export function canMessageRow(
  target: Row | null | undefined,
  viewer: Row | null | undefined,
  viewerUid: string | null | undefined,
  following: boolean,
): boolean {
  if (!viewerUid || !target) return false;
  const targetUid = String(target.uid ?? '');
  if (targetUid === '' || targetUid === viewerUid) return false;
  if (isSuspendedRow(target)) return false;
  if (isBlockedEitherWay(viewer, target)) return false;
  const permission = target.messagePermission;
  if (permission === 'nobody') return false;
  if (permission === 'followers') return following;
  return true;
}

export async function canViewPost(
  post: Post,
  viewerUid: string | null | undefined,
): Promise<boolean> {
  const [authorRow, viewerRow] = await Promise.all([
    post.authorId ? db.users.get(post.authorId) : Promise.resolve(undefined),
    viewerUid ? db.users.get(viewerUid) : Promise.resolve(undefined),
  ]);
  if (viewerUid && viewerUid === post.authorId) return true;
  const follows =
    viewerUid && post.visibility !== 'public'
      ? await isFollowing(viewerUid, post.authorId)
      : false;
  return canViewPostRow(
    post,
    authorRow as Row | undefined,
    viewerUid,
    viewerRow as Row | undefined,
    follows,
  );
}

export async function canViewProfile(
  targetUid: string,
  viewerUid: string | null | undefined,
): Promise<{ exists: boolean; suspended: boolean; blocked: boolean; allowed: boolean; following: boolean }> {
  const [target, viewer] = await Promise.all([
    db.users.get(targetUid),
    viewerUid ? db.users.get(viewerUid) : Promise.resolve(undefined),
  ]);
  if (!target) {
    return { exists: false, suspended: false, blocked: false, allowed: false, following: false };
  }
  const following = viewerUid ? await isFollowing(viewerUid, targetUid) : false;
  return {
    exists: true,
    suspended: isSuspendedRow(target),
    blocked: isBlockedEitherWay(viewer, target),
    allowed: canViewProfileRow(target, viewer, viewerUid, following),
    following,
  };
}

export async function canMessage(
  viewerUid: string | null | undefined,
  targetUid: string | null | undefined,
): Promise<boolean> {
  if (!viewerUid || !targetUid) return false;
  const [target, viewer] = await Promise.all([
    db.users.get(targetUid),
    db.users.get(viewerUid),
  ]);
  const following = await isFollowing(viewerUid, targetUid);
  return canMessageRow(target, viewer, viewerUid, following);
}

/** Filters posts down to those the viewer is permitted to see. */
export async function filterVisiblePosts(
  posts: Post[],
  viewerUid: string | null | undefined,
): Promise<Post[]> {
  if (posts.length === 0) return posts;
  const [userRows, followRows, viewerRow] = await Promise.all([
    db.users.toArray(),
    db.follows.toArray(),
    viewerUid ? db.users.get(viewerUid) : Promise.resolve(undefined),
  ]);
  const users = new Map<string, Row>();
  for (const row of userRows) users.set(String(row.uid ?? ''), row);
  const following = new Set<string>();
  if (viewerUid) {
    for (const row of followRows) {
      if (row.followerId === viewerUid && typeof row.followingId === 'string') {
        following.add(row.followingId);
      }
    }
  }
  return posts.filter((post) =>
    canViewPostRow(
      post,
      users.get(post.authorId),
      viewerUid,
      viewerRow as Row | undefined,
      following.has(post.authorId),
    ),
  );
}
