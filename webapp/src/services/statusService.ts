import { liveQuery, type Observable } from 'dexie';
import { STATUS_TTL_MS } from '../lib/constants';
import { id } from '../lib/ids';
import { db } from '../db/db';
import { UserStatus, type StatusVisibility } from '../models';
import { isBlockedEitherWay } from './socialAccess';
import { validateStatusMedia } from '../lib/chatMedia';

export const STATUS_ACCESS_ERROR = 'You can’t view this status.';
export const STATUS_OWNER_ERROR = 'You can only manage your own status.';
export const MAX_STATUS_TEXT_LENGTH = 700;

/** Configurable status rules (lifetime lives in lib/constants). */
export const STATUS_CONFIG = {
  ttlMs: STATUS_TTL_MS,
  maxTextLength: MAX_STATUS_TEXT_LENGTH,
  visibilities: ['public', 'followers', 'contacts'] as const,
};

const asStrings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];

export interface StatusAuthorGroup {
  authorId: string;
  name: string;
  username: string;
  avatarUrl: string;
  statuses: UserStatus[];
  latestAt: Date;
  hasUnviewed: boolean;
  /** True when every active status has expired by `now` (should not appear). */
  expired: boolean;
}

export class StatusService {
  private async shareChat(a: string, b: string): Promise<boolean> {
    const rows = await db.chats.toArray();
    for (const row of rows) {
      const members = new Set<string>(asStrings(row.memberIds));
      for (const extra of asStrings(row.attendeeIds)) members.add(extra);
      if (typeof row.organizerId === 'string' && row.organizerId) members.add(row.organizerId);
      if (members.has(a) && members.has(b)) return true;
    }
    return false;
  }

  private async follows(followerId: string, followingId: string): Promise<boolean> {
    const edge = await db.follows.get(`${followerId}_${followingId}`);
    return Boolean(edge);
  }

  /**
   * Viewer authorization for a status row: own statuses always pass; blocked
   * pairs never pass; otherwise visibility decides (public / followers /
   * contacts where contacts share a conversation).
   */
  async canViewStatus(
    status: Pick<UserStatus, 'authorId' | 'visibility' | 'expiresAt'>,
    viewerUid: string | null | undefined,
  ): Promise<boolean> {
    if (!viewerUid) return false;
    if (status.authorId === viewerUid) return true;
    const [author, viewer] = await Promise.all([
      db.users.get(status.authorId),
      db.users.get(viewerUid),
    ]);
    if (!author || !viewer) return false;
    if (isBlockedEitherWay(viewer, author)) return false;
    if (status.visibility === 'public') return true;
    if (status.visibility === 'followers') return this.follows(viewerUid, status.authorId);
    if (status.visibility === 'contacts') return this.shareChat(viewerUid, status.authorId);
    return false;
  }

  /** Publish a temporary text/image/video status. */
  async publishStatus(
    authorId: string,
    input: {
      text?: string;
      mediaUrl?: string;
      mediaKind?: '' | 'image' | 'video';
      mediaMime?: string;
      mediaName?: string;
      mediaSize?: number;
      visibility?: StatusVisibility;
      createdAt?: Date;
    },
  ): Promise<string> {
    if (!authorId) throw new Error('Sign in to post a status.');
    const author = await db.users.get(authorId);
    if (!author) throw new Error('Account not found.');
    const text = typeof input.text === 'string' ? input.text.trim() : '';
    if (text.length > STATUS_CONFIG.maxTextLength) {
      throw new Error(`Status text must be ${STATUS_CONFIG.maxTextLength} characters or fewer.`);
    }
    const mediaUrl = typeof input.mediaUrl === 'string' ? input.mediaUrl : '';
    const mediaKind = input.mediaKind === 'image' || input.mediaKind === 'video' ? input.mediaKind : '';
    if (text.length === 0 && mediaUrl.length === 0) {
      throw new Error('Add text, a photo or a video to your status.');
    }
    if (mediaUrl.length > 0) {
      if (mediaKind === '') {
        throw new Error('Status media must be an image or a video.');
      }
      validateStatusMedia({
        name: input.mediaName || 'status-media',
        mime: input.mediaMime || '',
        size: Number(input.mediaSize ?? 0),
        kind: mediaKind,
        url: mediaUrl,
      });
    }
    const visibility: StatusVisibility =
      input.visibility === 'followers' || input.visibility === 'contacts'
        ? input.visibility
        : 'public';
    const createdAt = input.createdAt instanceof Date ? input.createdAt : new Date();
    const status = new UserStatus({
      id: '',
      authorId,
      text,
      mediaUrl,
      mediaKind,
      mediaMime: input.mediaMime ?? '',
      mediaName: input.mediaName ?? '',
      mediaSize: Number(input.mediaSize ?? 0),
      visibility,
      createdAt,
      expiresAt: new Date(createdAt.getTime() + STATUS_CONFIG.ttlMs),
      viewedBy: [],
    });
    const statusId = id('status');
    await db.statuses.put({ ...status.toMap(), id: statusId });
    return statusId;
  }

  /** Active (non-expired) statuses visible to the viewer, newest first. */
  async activeStatusesFor(viewerUid: string, now: Date = new Date()): Promise<UserStatus[]> {
    if (!viewerUid) return [];
    const rows = await db.statuses.toArray();
    const out: UserStatus[] = [];
    for (const row of rows) {
      const status = UserStatus.fromMap(String(row.id ?? ''), row);
      if (status.isExpired(now)) continue;
      if (await this.canViewStatus(status, viewerUid)) out.push(status);
    }
    out.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return out;
  }

  /** Grouped status strip data: own status first, then unviewed, then viewed. */
  async statusGroupsFor(viewerUid: string, now: Date = new Date()): Promise<StatusAuthorGroup[]> {
    if (!viewerUid) return [];
    const statuses = await this.activeStatusesFor(viewerUid, now);
    const byAuthor = new Map<string, UserStatus[]>();
    for (const status of statuses) {
      const list = byAuthor.get(status.authorId) ?? [];
      list.push(status);
      byAuthor.set(status.authorId, list);
    }
    const groups: StatusAuthorGroup[] = [];
    for (const [authorId, list] of byAuthor) {
      const ordered = [...list].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      const user = await db.users.get(authorId);
      groups.push({
        authorId,
        name: user && typeof user.name === 'string' && user.name.trim() ? user.name : 'EventHub user',
        username: user && typeof user.username === 'string' ? user.username : '',
        avatarUrl: user && typeof user.avatarUrl === 'string' ? user.avatarUrl : '',
        statuses: ordered,
        latestAt: ordered[ordered.length - 1]?.createdAt ?? new Date(0),
        hasUnviewed: ordered.some((status) => status.authorId !== viewerUid && !status.isViewedBy(viewerUid)),
        expired: false,
      });
    }
    groups.sort((a, b) => {
      if (a.authorId === viewerUid) return -1;
      if (b.authorId === viewerUid) return 1;
      if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
      return b.latestAt.getTime() - a.latestAt.getTime();
    });
    return groups;
  }

  /** Live stream version of `statusGroupsFor`. */
  statusesFor(viewerUid: string): Observable<UserStatus[]> {
    return liveQuery(async () => {
      if (!viewerUid) return [];
      const rows = await db.statuses.toArray();
      const out: UserStatus[] = [];
      for (const row of rows) {
        const status = UserStatus.fromMap(String(row.id ?? ''), row);
        if (status.isExpired()) continue;
        if (await this.canViewStatus(status, viewerUid)) out.push(status);
      }
      out.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return out;
    });
  }

  /** Live grouped strip stream. */
  statusGroupsStream(viewerUid: string): Observable<StatusAuthorGroup[]> {
    return liveQuery(() => this.statusGroupsFor(viewerUid));
  }

  async getStatus(statusId: string): Promise<UserStatus | null> {
    const row = await db.statuses.get(statusId);
    return row ? UserStatus.fromMap(statusId, row) : null;
  }

  async markViewed(statusId: string, viewerUid: string): Promise<void> {
    if (!viewerUid) throw new Error(STATUS_ACCESS_ERROR);
    const row = await db.statuses.get(statusId);
    if (!row) throw new Error('Status not found.');
    const status = UserStatus.fromMap(statusId, row);
    if (status.isExpired()) throw new Error('This status has expired.');
    if (status.authorId === viewerUid) return;
    if (!(await this.canViewStatus(status, viewerUid))) {
      throw new Error(STATUS_ACCESS_ERROR);
    }
    const viewedBy = asStrings(row.viewedBy);
    if (viewedBy.includes(viewerUid)) return;
    viewedBy.push(viewerUid);
    await db.statuses.put({ ...row, viewedBy });
  }

  async deleteStatus(statusId: string, authorId: string): Promise<void> {
    const row = await db.statuses.get(statusId);
    if (!row) return;
    if (row.authorId !== authorId) throw new Error(STATUS_OWNER_ERROR);
    await db.statuses.delete(statusId);
  }

  /** Viewer list for one of the author's own statuses. */
  async viewersForStatus(
    statusId: string,
    authorId: string,
  ): Promise<Array<{ uid: string; name: string; avatarUrl: string; viewedAt?: string }>> {
    const row = await db.statuses.get(statusId);
    if (!row) return [];
    if (row.authorId !== authorId) throw new Error(STATUS_OWNER_ERROR);
    const out: Array<{ uid: string; name: string; avatarUrl: string; viewedAt?: string }> = [];
    for (const uid of asStrings(row.viewedBy)) {
      const user = await db.users.get(uid);
      out.push({
        uid,
        name: user && typeof user.name === 'string' ? user.name : 'EventHub user',
        avatarUrl: user && typeof user.avatarUrl === 'string' ? user.avatarUrl : '',
      });
    }
    return out;
  }

  /** Remaining lifetime in ms (0 when expired). */
  remainingMs(status: Pick<UserStatus, 'expiresAt'>, now: Date = new Date()): number {
    return Math.max(0, status.expiresAt.getTime() - now.getTime());
  }
}

export const statusService = new StatusService();
