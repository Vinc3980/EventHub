/**
 * Social + moderation models — mirrors of the Dart models in `lib/models/`
 * covering chat, posts, reviews, reports, follows and notifications.
 */

import { parseDate } from './core';

// ---------------------------------------------------------------------------
// Message / Chat
// ---------------------------------------------------------------------------

export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface MessageAttachment {
  id: string;
  name: string;
  url: string; // data URL / object URL stored locally
  kind: 'image' | 'video' | 'document';
  mime: string;
  size: number;
}

export class Message {
  id: string;
  chatId: string;
  senderId: string;
  text: string;
  timestamp: Date;
  status: MessageStatus;
  clientId?: string;
  attachments: MessageAttachment[];
  replyToMessageId?: string;
  replyToPreview?: string;
  forwardedFromName?: string;
  editedAt?: Date;
  deletedAt?: Date;

  constructor(
    init: Partial<Message> & { id: string; chatId: string; senderId: string; text: string },
  ) {
    this.id = init.id;
    this.chatId = init.chatId;
    this.senderId = init.senderId;
    this.text = init.text;
    this.timestamp = init.timestamp ?? new Date();
    this.status = init.status ?? 'sent';
    this.clientId = init.clientId;
    this.attachments = Array.isArray(init.attachments) ? init.attachments.filter((a) => a && typeof a.url === 'string' && a.url.length > 0) : [];
    this.replyToMessageId = init.replyToMessageId;
    this.replyToPreview = init.replyToPreview;
    this.forwardedFromName = init.forwardedFromName;
    this.editedAt = init.editedAt;
    this.deletedAt = init.deletedAt;
  }

  static fromMap(id: string, map: Record<string, unknown>): Message {
    const rawAtt = Array.isArray(map.attachments) ? (map.attachments as Array<Record<string, unknown>>) : [];
    const attachments: MessageAttachment[] = rawAtt
      .filter((a) => a && typeof a.url === 'string')
      .map((a) => ({
        id: String(a.id ?? ''),
        name: String(a.name ?? 'Attachment'),
        url: String(a.url ?? ''),
        kind: a.kind === 'video' ? 'video' : a.kind === 'image' ? 'image' : 'document',
        mime: String(a.mime ?? ''),
        size: Number(a.size ?? 0),
      }));
    return new Message({
      id,
      chatId: (map.chatId as string) ?? '',
      senderId: (map.senderId as string) ?? '',
      text: (map.text as string) ?? '',
      timestamp: parseDate(map.timestamp) ?? new Date(0),
      status: ((map.status as string) ?? 'sent') as MessageStatus,
      clientId: (map.clientId as string) ?? undefined,
      attachments,
      replyToMessageId: (map.replyToMessageId as string) ?? undefined,
      replyToPreview: (map.replyToPreview as string) ?? undefined,
      forwardedFromName: (map.forwardedFromName as string) ?? undefined,
      editedAt: parseDate(map.editedAt) ?? undefined,
      deletedAt: parseDate(map.deletedAt) ?? undefined,
    });
  }

  toMap(): Record<string, unknown> {
    return {
      chatId: this.chatId,
      senderId: this.senderId,
      text: this.text,
      timestamp: this.timestamp.toISOString(),
      status: this.status,
      clientId: this.clientId ?? null,
      attachments: this.attachments,
      replyToMessageId: this.replyToMessageId ?? null,
      replyToPreview: this.replyToPreview ?? null,
      forwardedFromName: this.forwardedFromName ?? null,
      editedAt: this.editedAt ? this.editedAt.toISOString() : null,
      deletedAt: this.deletedAt ? this.deletedAt.toISOString() : null,
    };
  }
}

export class Chat {
  id: string;
  eventId: string;
  organizerId: string;
  attendeeIds: string[];
  lastMessage: string;
  lastMessageAt: Date;
  /** attendee-side unread count, keyed by uid (local, since there is no backend) */
  unreadCounts: Record<string, number>;
  isPinned: boolean;
  isMuted: boolean;
  isBroadcast: boolean;

  constructor(init: Partial<Chat> & { id: string; eventId: string; organizerId: string }) {
    this.id = init.id;
    this.eventId = init.eventId;
    this.organizerId = init.organizerId;
    this.attendeeIds = init.attendeeIds ?? [];
    this.lastMessage = init.lastMessage ?? '';
    this.lastMessageAt = init.lastMessageAt ?? new Date();
    this.unreadCounts = init.unreadCounts ?? {};
    this.isPinned = init.isPinned ?? false;
    this.isMuted = init.isMuted ?? false;
    this.isBroadcast = init.isBroadcast ?? false;
  }

  static fromMap(id: string, map: Record<string, unknown>): Chat {
    return new Chat({
      id,
      eventId: (map.eventId as string) ?? '',
      organizerId: (map.organizerId as string) ?? '',
      attendeeIds: (map.attendeeIds as string[]) ?? [],
      lastMessage: (map.lastMessage as string) ?? '',
      lastMessageAt: parseDate(map.lastMessageAt) ?? new Date(0),
      unreadCounts: (map.unreadCounts as Record<string, number>) ?? {},
      isPinned: map.isPinned === true,
      isMuted: map.isMuted === true,
      isBroadcast: map.isBroadcast === true,
    });
  }

  toMap(): Record<string, unknown> {
    return {
      eventId: this.eventId,
      organizerId: this.organizerId,
      attendeeIds: this.attendeeIds,
      lastMessage: this.lastMessage,
      lastMessageAt: this.lastMessageAt.toISOString(),
      unreadCounts: this.unreadCounts,
      isPinned: this.isPinned,
      isMuted: this.isMuted,
      isBroadcast: this.isBroadcast,
    };
  }
}

// ---------------------------------------------------------------------------
// Temporary status (24h by default — separate from feed posts)
// ---------------------------------------------------------------------------

export type StatusVisibility = 'public' | 'followers' | 'contacts';
export type StatusMediaKind = '' | 'image' | 'video';

export class UserStatus {
  id: string;
  authorId: string;
  text: string;
  mediaUrl: string;
  mediaKind: StatusMediaKind;
  mediaMime: string;
  mediaName: string;
  mediaSize: number;
  visibility: StatusVisibility;
  createdAt: Date;
  expiresAt: Date;
  viewedBy: string[];

  constructor(init: Partial<UserStatus> & { id: string; authorId: string }) {
    this.id = init.id;
    this.authorId = init.authorId;
    this.text = init.text ?? '';
    this.mediaUrl = init.mediaUrl ?? '';
    this.mediaKind = init.mediaKind === 'image' || init.mediaKind === 'video' ? init.mediaKind : '';
    this.mediaMime = init.mediaMime ?? '';
    this.mediaName = init.mediaName ?? '';
    this.mediaSize = Number(init.mediaSize ?? 0);
    this.visibility =
      init.visibility === 'followers' || init.visibility === 'contacts'
        ? init.visibility
        : 'public';
    this.createdAt = init.createdAt ?? new Date();
    this.expiresAt = init.expiresAt ?? new Date(this.createdAt.getTime() + 24 * 60 * 60 * 1000);
    this.viewedBy = Array.isArray(init.viewedBy)
      ? init.viewedBy.filter((uid): uid is string => typeof uid === 'string')
      : [];
  }

  static fromMap(id: string, map: Record<string, unknown>): UserStatus {
    return new UserStatus({
      id,
      authorId: (map.authorId as string) ?? '',
      text: (map.text as string) ?? '',
      mediaUrl: (map.mediaUrl as string) ?? '',
      mediaKind:
        map.mediaKind === 'image' || map.mediaKind === 'video' ? map.mediaKind : '',
      mediaMime: (map.mediaMime as string) ?? '',
      mediaName: (map.mediaName as string) ?? '',
      mediaSize: Number(map.mediaSize ?? 0),
      visibility:
        map.visibility === 'followers' || map.visibility === 'contacts'
          ? map.visibility
          : 'public',
      createdAt: parseDate(map.createdAt) ?? new Date(0),
      expiresAt: parseDate(map.expiresAt) ?? new Date(0),
      viewedBy: Array.isArray(map.viewedBy)
        ? (map.viewedBy as unknown[]).filter((uid): uid is string => typeof uid === 'string')
        : [],
    });
  }

  toMap(): Record<string, unknown> {
    return {
      authorId: this.authorId,
      text: this.text,
      mediaUrl: this.mediaUrl,
      mediaKind: this.mediaKind,
      mediaMime: this.mediaMime,
      mediaName: this.mediaName,
      mediaSize: this.mediaSize,
      visibility: this.visibility,
      createdAt: this.createdAt.toISOString(),
      expiresAt: this.expiresAt.toISOString(),
      viewedBy: this.viewedBy,
    };
  }

  isExpired(now: Date = new Date()): boolean {
    return this.expiresAt.getTime() <= now.getTime();
  }

  isViewedBy(uid: string | null | undefined): boolean {
    return Boolean(uid) && this.viewedBy.includes(uid as string);
  }
}

// ---------------------------------------------------------------------------
// Post
// ---------------------------------------------------------------------------

/** A single comment hanging off a feed post (rows are embedded, not a table). */
export interface PostComment {
  id: string;
  authorId: string;
  text: string;
  createdAt: string; // ISO
}

export type PostVisibility = 'public' | 'followers' | 'private';

export class Post {
  id: string;
  authorId: string;
  eventId?: string;
  text: string;
  visibility: PostVisibility;
  /** Primary media URL (first gallery item) — kept for older callers. */
  mediaUrl: string;
  /**
   * All images attached to the post. A single-image post has one entry; the
   * composer currently writes one attachment, but gallery posts render as a
   * swipeable stage with a counter and lightbox.
   */
  mediaUrls: string[];
  /** Ordered media items for mixed image/video posts. */
  mediaItems: Array<{ url: string; kind: 'image' | 'video' }>;
  isVideo: boolean;
  timestamp: Date;
  likeIds: string[];
  commentCount: number;
  comments: PostComment[];

  constructor(init: Partial<Post> & { id: string; authorId: string; text: string }) {
    this.id = init.id;
    this.authorId = init.authorId;
    this.eventId = init.eventId;
    this.text = init.text;
    this.visibility = init.visibility === 'followers' || init.visibility === 'private' ? init.visibility : 'public';
    const normalizedItems = Array.isArray(init.mediaItems)
      ? init.mediaItems
          .filter((item) => item && typeof item.url === 'string' && item.url.length > 0)
          .map((item) => ({ url: item.url, kind: item.kind === 'video' ? 'video' as const : 'image' as const }))
      : undefined;
    this.mediaUrls = init.mediaUrls
      ? init.mediaUrls.filter((url) => url.length > 0)
      : init.mediaUrl && init.mediaUrl.length > 0
        ? [init.mediaUrl]
        : [];
    this.mediaItems = normalizedItems && normalizedItems.length > 0
      ? normalizedItems
      : this.mediaUrls.map((url) => ({ url, kind: (init.isVideo ? 'video' : 'image') as 'image' | 'video' }));
    // `mediaUrl` always mirrors the first gallery item so callers that only
    // read the primary URL (cards, search, legacy rows) keep working.
    this.mediaUrl =
      init.mediaUrl && init.mediaUrl.length > 0 ? init.mediaUrl : (this.mediaItems[0]?.url ?? this.mediaUrls[0] ?? '');
    if (!init.mediaUrls || init.mediaUrls.length === 0) {
      this.mediaUrls = this.mediaItems.map((item) => item.url);
    }
    this.isVideo = init.isVideo ?? this.mediaItems.some((item) => item.kind === 'video');
    this.timestamp = init.timestamp ?? new Date();
    this.likeIds = init.likeIds ?? [];
    this.comments = init.comments ?? [];
    // Older rows (and callers that only pass `comments`) keep the denormalised
    // counter in step with the embedded list.
    this.commentCount = init.commentCount ?? this.comments.length;
  }

  static fromMap(id: string, map: Record<string, unknown>): Post {
    const comments = Array.isArray(map.comments) ? (map.comments as PostComment[]) : [];
    const storedMedia = Array.isArray(map.mediaUrls)
      ? (map.mediaUrls as string[]).filter((url) => typeof url === 'string' && url.length > 0)
      : undefined;
    const storedItems = Array.isArray(map.mediaItems)
      ? (map.mediaItems as Array<Record<string, unknown>>)
          .filter((item) => item && typeof item.url === 'string' && String(item.url).length > 0)
          .map((item) => ({ url: String(item.url), kind: item.kind === 'video' ? 'video' as const : 'image' as const }))
      : undefined;
    return new Post({
      id,
      authorId: (map.authorId as string) ?? '',
      eventId: (map.eventId as string) ?? undefined,
      text: (map.text as string) ?? '',
      visibility:
        map.visibility === 'followers' || map.visibility === 'private'
          ? map.visibility
          : 'public',
      mediaUrl: (map.mediaUrl as string) ?? '',
      mediaUrls: storedMedia,
      mediaItems: storedItems,
      isVideo: map.isVideo === true,
      timestamp: parseDate(map.timestamp) ?? new Date(0),
      likeIds: (map.likeIds as string[]) ?? [],
      comments,
      // Rows written before embedded comments existed keep their stored count.
      commentCount: Array.isArray(map.comments)
        ? comments.length
        : Number(map.commentCount ?? 0),
    });
  }

  toMap(): Record<string, unknown> {
    return {
      authorId: this.authorId,
      eventId: this.eventId ?? null,
      text: this.text,
      visibility: this.visibility,
      mediaUrl: this.mediaUrl,
      mediaUrls: this.mediaUrls,
      mediaItems: this.mediaItems,
      isVideo: this.isVideo,
      timestamp: this.timestamp.toISOString(),
      likeIds: this.likeIds,
      commentCount: this.commentCount,
      comments: this.comments,
    };
  }
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

export class Review {
  id: string;
  eventId: string;
  userId: string;
  rating: number;
  comment: string;
  timestamp: Date;

  constructor(init: {
    id: string;
    eventId: string;
    userId: string;
    rating: number;
    comment: string;
    timestamp: Date;
  }) {
    this.id = init.id;
    this.eventId = init.eventId;
    this.userId = init.userId;
    this.rating = init.rating;
    this.comment = init.comment;
    this.timestamp = init.timestamp;
  }

  static fromMap(id: string, map: Record<string, unknown>): Review {
    return new Review({
      id,
      eventId: (map.eventId as string) ?? '',
      userId: (map.userId as string) ?? '',
      rating: Number(map.rating ?? 0),
      comment: (map.comment as string) ?? '',
      timestamp: parseDate(map.timestamp) ?? new Date(0),
    });
  }

  toMap(): Record<string, unknown> {
    return {
      eventId: this.eventId,
      userId: this.userId,
      rating: this.rating,
      comment: this.comment,
      timestamp: this.timestamp.toISOString(),
    };
  }
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

export type ReportReason =
  | 'spam'
  | 'harassment'
  | 'scam'
  | 'inappropriate'
  | 'impersonation'
  | 'other';
export type ReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';

export type ReportTargetType = 'event' | 'user' | 'post' | 'message' | 'status' | 'conversation';

export class Report {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reporterId: string;
  reason: ReportReason;
  details: string;
  status: ReportStatus;
  createdAt: Date;
  resolutionNote?: string;

  constructor(init: {
    id: string;
    targetType: ReportTargetType;
    targetId: string;
    reporterId: string;
    reason: ReportReason;
    details: string;
    createdAt: Date;
  }) {
    this.id = init.id;
    this.targetType = init.targetType;
    this.targetId = init.targetId;
    this.reporterId = init.reporterId;
    this.reason = init.reason;
    this.details = init.details;
    this.createdAt = init.createdAt;
    this.status = 'open';
  }

  static fromMap(id: string, map: Record<string, unknown>): Report {
    const r = new Report({
      id,
      targetType: ((map.targetType as string) ?? 'event') as ReportTargetType,
      targetId: (map.targetId as string) ?? '',
      reporterId: (map.reporterId as string) ?? '',
      reason: ((map.reason as string) ?? 'other') as ReportReason,
      details: (map.details as string) ?? '',
      createdAt: parseDate(map.createdAt) ?? new Date(0),
    });
    r.status = ((map.status as string) ?? 'open') as ReportStatus;
    r.resolutionNote = (map.resolutionNote as string) ?? undefined;
    return r;
  }

  toMap(): Record<string, unknown> {
    return {
      targetType: this.targetType,
      targetId: this.targetId,
      reporterId: this.reporterId,
      reason: this.reason,
      details: this.details,
      status: this.status,
      createdAt: this.createdAt.toISOString(),
      resolutionNote: this.resolutionNote ?? null,
    };
  }
}

// ---------------------------------------------------------------------------
// Follow
// ---------------------------------------------------------------------------

export class Follow {
  id: string;
  followerId: string;
  followingId: string;
  createdAt: Date;

  constructor(init: { id: string; followerId: string; followingId: string; createdAt: Date }) {
    this.id = init.id;
    this.followerId = init.followerId;
    this.followingId = init.followingId;
    this.createdAt = init.createdAt;
  }

  static fromMap(id: string, map: Record<string, unknown>): Follow {
    return new Follow({
      id,
      followerId: (map.followerId as string) ?? '',
      followingId: (map.followingId as string) ?? '',
      createdAt: parseDate(map.createdAt) ?? new Date(0),
    });
  }

  toMap(): Record<string, unknown> {
    return {
      followerId: this.followerId,
      followingId: this.followingId,
      createdAt: this.createdAt.toISOString(),
    };
  }
}

// ---------------------------------------------------------------------------
// Notification
// ---------------------------------------------------------------------------

export type NotificationType =
  | 'post_like'
  | 'new_comment'
  | 'new_follower'
  | 'new_follow'
  | 'event_invitation'
  | 'event_update'
  | 'event_reminder'
  | 'booking_confirmed'
  | 'booking_cancelled'
  | 'ticket_update'
  | 'order_update'
  | 'refund_approved'
  | 'refund_denied'
  | 'waitlist_spot'
  | 'waitlist_spot_available'
  | 'new_chat_message'
  | 'message'
  | 'sms_thank_you'
  | 'event_post'
  | 'moderation'
  | 'review';

export type NotificationTargetType =
  | 'post'
  | 'comment'
  | 'user'
  | 'event'
  | 'booking'
  | 'ticket'
  | 'conversation'
  | 'none';

export class Notification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  referenceId?: string;
  deepLink?: string;
  read: boolean;
  actorId?: string;
  targetType?: NotificationTargetType;
  targetId?: string;
  postId?: string;
  commentId?: string;
  eventId?: string;
  bookingId?: string;
  ticketId?: string;
  conversationId?: string;
  createdAt: Date;

  constructor(init: {
    id: string;
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    createdAt: Date;
    referenceId?: string;
    deepLink?: string;
    read?: boolean;
    actorId?: string;
    targetType?: NotificationTargetType;
    targetId?: string;
    postId?: string;
    commentId?: string;
    eventId?: string;
    bookingId?: string;
    ticketId?: string;
    conversationId?: string;
  }) {
    this.id = init.id;
    this.userId = init.userId;
    this.type = init.type;
    this.title = init.title;
    this.body = init.body;
    this.referenceId = init.referenceId;
    this.deepLink = init.deepLink;
    this.read = init.read === true;
    this.actorId = init.actorId;
    this.targetType = init.targetType;
    this.targetId = init.targetId;
    this.postId = init.postId;
    this.commentId = init.commentId;
    this.eventId = init.eventId;
    this.bookingId = init.bookingId;
    this.ticketId = init.ticketId;
    this.conversationId = init.conversationId;
    this.createdAt = init.createdAt;
  }

  static fromMap(id: string, map: Record<string, unknown>): Notification {
    return new Notification({
      id,
      userId: (map.userId as string) ?? '',
      type: ((map.type as string) ?? 'order_update') as NotificationType,
      title: (map.title as string) ?? '',
      body: (map.body as string) ?? '',
      referenceId: (map.referenceId as string) ?? undefined,
      deepLink: (map.deepLink as string) ?? undefined,
      read: map.read === true,
      actorId: (map.actorId as string) ?? undefined,
      targetType: (map.targetType as NotificationTargetType) ?? undefined,
      targetId: (map.targetId as string) ?? undefined,
      postId: (map.postId as string) ?? undefined,
      commentId: (map.commentId as string) ?? undefined,
      eventId: (map.eventId as string) ?? undefined,
      bookingId: (map.bookingId as string) ?? undefined,
      ticketId: (map.ticketId as string) ?? undefined,
      conversationId: (map.conversationId as string) ?? undefined,
      createdAt: parseDate(map.createdAt) ?? new Date(0),
    });
  }

  toMap(): Record<string, unknown> {
    return {
      userId: this.userId,
      type: this.type,
      title: this.title,
      body: this.body,
      referenceId: this.referenceId ?? null,
      deepLink: this.deepLink ?? null,
      read: this.read,
      actorId: this.actorId ?? null,
      targetType: this.targetType ?? null,
      targetId: this.targetId ?? null,
      postId: this.postId ?? null,
      commentId: this.commentId ?? null,
      eventId: this.eventId ?? null,
      bookingId: this.bookingId ?? null,
      ticketId: this.ticketId ?? null,
      conversationId: this.conversationId ?? null,
      createdAt: this.createdAt.toISOString(),
    };
  }
}
