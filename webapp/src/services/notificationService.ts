import { liveQuery, type Observable, type Observer } from 'dexie';
import { id } from '../lib/ids';
import { db } from '../db/db';
import {
  Notification,
  Post,
  type NotificationTargetType,
  type NotificationType,
} from '../models';
import { canViewPost, isBlockedEitherWay, isSuspendedRow } from './socialAccess';

type Row = Record<string, unknown>;
type ForegroundEvent = Record<string, string>;

export const NOTIFICATION_UNAVAILABLE_MESSAGE = 'This content is no longer available.';

const isString = (value: unknown): value is string => typeof value === 'string';

const asStringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter(isString) : [];

const rowId = (row: Row): string => String(row.id ?? '');

const KNOWN_TYPES = new Set<string>([
  'post_like',
  'new_comment',
  'new_follower',
  'new_follow',
  'event_invitation',
  'event_update',
  'event_reminder',
  'booking_confirmed',
  'booking_cancelled',
  'ticket_update',
  'order_update',
  'refund_approved',
  'refund_denied',
  'waitlist_spot',
  'waitlist_spot_available',
  'new_chat_message',
  'message',
  'sms_thank_you',
  'event_post',
  'moderation',
  'review',
]);

function firstNonEmpty(...values: Array<string | undefined | null>): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim().length > 0) return value;
  }
  return '';
}

function chatMembers(row: Row): string[] {
  const members = new Set<string>(asStringList(row.memberIds));
  for (const member of asStringList(row.attendeeIds)) members.add(member);
  if (isString(row.organizerId) && row.organizerId !== '') members.add(row.organizerId);
  return [...members];
}

/**
 * Synchronous route builder driven strictly by structured `type` + IDs. The
 * legacy free-form `deepLink` is only consulted for unknown types.
 */
export function buildNotificationPath(item: Notification): string {
  switch (item.type) {
    case 'post_like': {
      const postId = firstNonEmpty(item.postId, item.targetId, item.referenceId);
      return postId ? `/post/${postId}` : '/notifications';
    }
    case 'new_comment': {
      const postId = firstNonEmpty(item.postId, item.targetId, item.referenceId);
      return postId ? `/post/${postId}?comments=1` : '/notifications';
    }
    case 'new_follower':
    case 'new_follow': {
      const actorId = firstNonEmpty(item.actorId, item.targetId, item.referenceId);
      return actorId ? `/u/${actorId}` : '/notifications';
    }
    case 'booking_confirmed':
    case 'booking_cancelled':
    case 'order_update':
    case 'refund_approved':
    case 'refund_denied': {
      const bookingId = firstNonEmpty(item.bookingId, item.targetId, item.referenceId);
      return bookingId ? `/booking/${bookingId}` : '/notifications';
    }
    case 'ticket_update': {
      const ticketId = firstNonEmpty(item.ticketId, item.targetType === 'ticket' ? item.targetId : '');
      const bookingId = firstNonEmpty(item.bookingId, item.targetType !== 'ticket' ? item.targetId : '', item.referenceId);
      if (bookingId) {
        return ticketId
          ? `/booking/${bookingId}?ticket=${encodeURIComponent(ticketId)}`
          : `/booking/${bookingId}`;
      }
      return ticketId ? `/booking/${ticketId}?ticket=${encodeURIComponent(ticketId)}` : '/notifications';
    }
    case 'event_invitation':
    case 'event_update':
    case 'event_reminder':
    case 'waitlist_spot':
    case 'waitlist_spot_available':
    case 'sms_thank_you': {
      const eventId = firstNonEmpty(
        item.eventId,
        item.targetType === 'event' ? item.targetId : '',
        item.targetId,
        item.referenceId,
      );
      return eventId ? `/event/${eventId}` : '/notifications';
    }
    case 'new_chat_message':
    case 'message': {
      const conversationId = firstNonEmpty(
        item.conversationId,
        item.targetId,
        item.referenceId,
      );
      return conversationId ? `/chats/${conversationId}` : '/notifications';
    }
    case 'event_post': {
      const postId = firstNonEmpty(item.postId, item.type === 'event_post' ? '' : item.targetId);
      if (postId) return `/post/${postId}`;
      const eventId = firstNonEmpty(
        item.eventId,
        item.targetType === 'event' ? item.targetId : '',
        item.targetId,
        item.referenceId,
      );
      return eventId ? `/event/${eventId}` : '/notifications';
    }
    default: {
      if (!KNOWN_TYPES.has(item.type) && item.deepLink && item.deepLink.trim().length > 0) {
        return item.deepLink;
      }
      return '/notifications';
    }
  }
}

interface Destination {
  path: string;
  available: boolean;
  message: string;
}

const UNAVAILABLE: Destination = {
  path: '/notifications',
  available: false,
  message: NOTIFICATION_UNAVAILABLE_MESSAGE,
};

async function bookingAccessible(
  booking: Row | null | undefined,
  viewerUid: string | null | undefined,
): Promise<boolean> {
  if (!booking) return false;
  const ownerId = isString(booking.userId) ? booking.userId : '';
  if (!viewerUid) return ownerId === '';
  if (ownerId === '' || ownerId === viewerUid) return true;
  const eventId = isString(booking.eventId) ? booking.eventId : '';
  if (eventId === '') return false;
  const event = await db.events.get(eventId);
  return isString(event?.ownerId) && event?.ownerId === viewerUid;
}

/**
 * Validates that a notification's structured destination still exists and is
 * accessible to the viewer. Inaccessible/deleted targets return an
 * unavailable result instead of a dead navigation.
 */
export async function resolveDestination(
  item: Notification,
  viewerUid: string | null | undefined,
): Promise<Destination> {
  switch (item.type) {
    case 'post_like':
    case 'new_comment': {
      const postId = firstNonEmpty(item.postId, item.targetId, item.referenceId);
      if (!postId) return UNAVAILABLE;
      const row = await db.posts.get(postId);
      if (!row) return UNAVAILABLE;
      const post = Post.fromMap(postId, row);
      if (!(await canViewPost(post, viewerUid))) return UNAVAILABLE;
      if (item.type === 'new_comment' && item.commentId) {
        if (!post.comments.some((comment) => comment.id === item.commentId)) {
          return UNAVAILABLE;
        }
      }
      return {
        path:
          item.type === 'new_comment'
            ? `/post/${postId}?comments=1`
            : `/post/${postId}`,
        available: true,
        message: '',
      };
    }
    case 'new_follower':
    case 'new_follow': {
      const actorId = firstNonEmpty(item.actorId, item.targetId, item.referenceId);
      if (!actorId) return UNAVAILABLE;
      const actor = await db.users.get(actorId);
      if (!actor) return UNAVAILABLE;
      if (isSuspendedRow(actor)) return UNAVAILABLE;
      const viewer = viewerUid ? await db.users.get(viewerUid) : undefined;
      if (isBlockedEitherWay(viewer, actor)) return UNAVAILABLE;
      return { path: `/u/${actorId}`, available: true, message: '' };
    }
    case 'booking_confirmed':
    case 'booking_cancelled':
    case 'order_update':
    case 'refund_approved':
    case 'refund_denied': {
      const bookingId = firstNonEmpty(item.bookingId, item.targetId, item.referenceId);
      if (!bookingId) return UNAVAILABLE;
      const booking = await db.bookings.get(bookingId);
      if (!(await bookingAccessible(booking, viewerUid))) return UNAVAILABLE;
      return { path: `/booking/${bookingId}`, available: true, message: '' };
    }
    case 'ticket_update': {
      const explicitTicketId = firstNonEmpty(
        item.ticketId,
        item.targetType === 'ticket' ? item.targetId : '',
      );
      const ticketId = explicitTicketId;
      let bookingId = firstNonEmpty(item.bookingId);
      if (ticketId) {
        const ticket = await db.tickets.get(ticketId);
        if (!ticket) return UNAVAILABLE;
        const linkedBookingId = isString(ticket.bookingId) ? ticket.bookingId : '';
        if (linkedBookingId === '') return UNAVAILABLE;
        if (bookingId === '') bookingId = linkedBookingId;
        const booking = await db.bookings.get(bookingId);
        if (!(await bookingAccessible(booking, viewerUid))) return UNAVAILABLE;
      } else {
        bookingId = firstNonEmpty(bookingId, item.targetId, item.referenceId);
        const booking = bookingId ? await db.bookings.get(bookingId) : undefined;
        if (!(await bookingAccessible(booking, viewerUid))) return UNAVAILABLE;
      }
      return {
        path: ticketId
          ? `/booking/${bookingId}?ticket=${encodeURIComponent(ticketId)}`
          : `/booking/${bookingId}`,
        available: true,
        message: '',
      };
    }
    case 'event_invitation':
    case 'event_update':
    case 'event_reminder':
    case 'waitlist_spot':
    case 'waitlist_spot_available':
    case 'sms_thank_you': {
      const eventId = firstNonEmpty(
        item.eventId,
        item.targetType === 'event' ? item.targetId : '',
        item.targetId,
        item.referenceId,
      );
      if (!eventId) return UNAVAILABLE;
      const event = await db.events.get(eventId);
      if (!event) return UNAVAILABLE;
      return { path: `/event/${eventId}`, available: true, message: '' };
    }
    case 'event_post': {
      const postId = firstNonEmpty(item.postId);
      if (postId) {
        const row = await db.posts.get(postId);
        if (!row) return UNAVAILABLE;
        const post = Post.fromMap(postId, row);
        if (!(await canViewPost(post, viewerUid))) return UNAVAILABLE;
        return { path: `/post/${postId}`, available: true, message: '' };
      }
      const eventId = firstNonEmpty(item.eventId, item.targetId, item.referenceId);
      if (!eventId) return UNAVAILABLE;
      const event = await db.events.get(eventId);
      if (!event) return UNAVAILABLE;
      return { path: `/event/${eventId}`, available: true, message: '' };
    }
    case 'new_chat_message':
    case 'message': {
      const conversationId = firstNonEmpty(
        item.conversationId,
        item.targetId,
        item.referenceId,
      );
      if (!conversationId) return UNAVAILABLE;
      const chat = await db.chats.get(conversationId);
      if (!chat) return UNAVAILABLE;
      if (!viewerUid) return UNAVAILABLE;
      if (!chatMembers(chat).includes(viewerUid)) return UNAVAILABLE;
      if (chat.type === 'direct') {
        const otherId = chatMembers(chat).find((member) => member !== viewerUid);
        if (otherId) {
          const [viewer, other] = await Promise.all([
            db.users.get(viewerUid),
            db.users.get(otherId),
          ]);
          if (other && isSuspendedRow(other)) return UNAVAILABLE;
          if (isBlockedEitherWay(viewer, other)) return UNAVAILABLE;
        }
      }
      return { path: `/chats/${conversationId}`, available: true, message: '' };
    }
    case 'moderation':
    case 'review':
      return { path: '/notifications', available: true, message: '' };
    default: {
      if (!KNOWN_TYPES.has(item.type) && item.deepLink && item.deepLink.trim().length > 0) {
        return { path: item.deepLink, available: true, message: '' };
      }
      return { path: '/notifications', available: true, message: '' };
    }
  }
}

export class NotificationService {
  private readonly foregroundListeners = new Set<(value: ForegroundEvent) => void>();

  get onForegroundNotification(): Observable<ForegroundEvent> {
    const listeners = this.foregroundListeners;
    const subscribe = (
      observerOrNext?: Partial<Observer<ForegroundEvent>> | ((value: ForegroundEvent) => void),
    ): { unsubscribe: () => void; closed: boolean } => {
      const next =
        typeof observerOrNext === 'function' ? observerOrNext : observerOrNext?.next;
      if (!next) return { unsubscribe: () => undefined, closed: true };
      listeners.add(next);
      return {
        unsubscribe: () => {
          listeners.delete(next);
        },
        closed: false,
      };
    };
    return { subscribe } as unknown as Observable<ForegroundEvent>;
  }

  async saveFcmToken(uid: string, token: string): Promise<void> {
    const profile = await db.users.get(uid);
    if (!profile) return;
    const tokens = asStringList(profile.fcmTokens);
    if (!tokens.includes(token)) {
      tokens.push(token);
      await db.users.put({ ...profile, uid, fcmTokens: tokens });
    }
  }

  async requestPermission(): Promise<boolean> {
    return true;
  }

  async saveLocal(params: {
    uid: string;
    title: string;
    body: string;
    type: NotificationType | string;
    targetId?: string;
    referenceId?: string;
    deepLink?: string;
    read?: boolean;
    actorId?: string;
    targetType?: NotificationTargetType;
    postId?: string;
    commentId?: string;
    eventId?: string;
    bookingId?: string;
    ticketId?: string;
    conversationId?: string;
  }): Promise<string> {
    const notificationId = id('ntf');
    const notification = new Notification({
      id: notificationId,
      userId: params.uid,
      type: params.type as NotificationType,
      title: params.title,
      body: params.body,
      referenceId: params.referenceId ?? params.targetId,
      deepLink: params.deepLink,
      read: params.read,
      actorId: params.actorId,
      targetType: params.targetType,
      targetId: params.targetId,
      postId: params.postId,
      commentId: params.commentId,
      eventId: params.eventId,
      bookingId: params.bookingId,
      ticketId: params.ticketId,
      conversationId: params.conversationId,
      createdAt: new Date(),
    });
    await db.notifications.put({ ...notification.toMap(), id: notificationId });
    return notificationId;
  }

  receiveForegroundNotification(params: {
    title: string;
    body: string;
    type: string;
    targetId: string;
  }): void {
    const event: ForegroundEvent = {
      title: params.title,
      body: params.body,
      type: params.type,
      targetId: params.targetId,
    };
    for (const listener of this.foregroundListeners) listener(event);
  }

  static routeForNotification(type: string, targetId: string): string {
    const notification = new Notification({
      id: '',
      userId: '',
      type: type as NotificationType,
      title: '',
      body: '',
      createdAt: new Date(0),
      targetId,
      referenceId: targetId,
      actorId: type === 'new_follower' || type === 'new_follow' ? targetId : undefined,
      postId: type === 'post_like' || type === 'new_comment' ? targetId : undefined,
      eventId:
        type === 'event_reminder' ||
        type === 'event_update' ||
        type === 'event_invitation' ||
        type === 'waitlist_spot' ||
        type === 'waitlist_spot_available' ||
        type === 'sms_thank_you'
          ? targetId
          : undefined,
      bookingId:
        type === 'booking_confirmed' ||
        type === 'booking_cancelled' ||
        type === 'order_update' ||
        type === 'refund_approved' ||
        type === 'refund_denied' ||
        type === 'ticket_update'
          ? targetId
          : undefined,
      conversationId:
        type === 'new_chat_message' || type === 'message' ? targetId : undefined,
    });
    return buildNotificationPath(notification);
  }

  buildPath(item: Notification): string {
    return buildNotificationPath(item);
  }

  resolveDestination(
    item: Notification,
    viewerUid: string | null | undefined,
  ): Promise<Destination> {
    return resolveDestination(item, viewerUid);
  }

  notificationsForUser(uid: string): Observable<Notification[]> {
    return liveQuery(async () => {
      const rows = await db.notifications.toArray();
      const notifications = rows
        .filter((row) => row.userId === uid || row.uid === uid)
        .map((row) => Notification.fromMap(rowId(row), row));
      notifications.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return notifications;
    });
  }

  async markRead(notificationId: string): Promise<void> {
    const row = await db.notifications.get(notificationId);
    if (!row) return;
    await db.notifications.put({ ...row, read: true });
  }

  async markAllRead(uid: string): Promise<void> {
    const rows = await db.notifications.toArray();
    for (const row of rows) {
      if ((row.userId === uid || row.uid === uid) && row.read !== true) {
        await db.notifications.put({ ...row, read: true });
      }
    }
  }

  async unreadCount(uid: string): Promise<number> {
    const rows = await db.notifications.toArray();
    return rows.filter(
      (row) => (row.userId === uid || row.uid === uid) && row.read === false,
    ).length;
  }

  unreadCountStream(uid: string): Observable<number> {
    return liveQuery(async () => {
      const rows = await db.notifications.toArray();
      return rows.filter(
        (row) => (row.userId === uid || row.uid === uid) && row.read === false,
      ).length;
    });
  }

  dispose(): void {
    this.foregroundListeners.clear();
  }
}

export const notificationService = new NotificationService();
