import { useEffect, useMemo, useState } from 'react';
import type { Observable } from 'dexie';
import { db } from '../db/db';
import { useLive, useLiveQuery } from '../db/live';
import { chatService } from '../services/chatService';
import { statusService, type StatusAuthorGroup } from '../services/statusService';
import { followService } from '../services/followService';
import { notificationService } from '../services/notificationService';
import { useNow } from '../hooks/useNow';
import { reviewService } from '../services/reviewService';
import { EventService } from '../services/eventService';
import { RegistrationService } from '../services/registrationService';
import { postService } from '../services/postService';
import {
  type Booking,
  type Chat,
  Event,
  Message,
  type Notification,
  Post,
  type Review,
  User,
} from '../models';

const eventService = new EventService();
const registrationService = new RegistrationService();

export interface StreamState<T> {
  data: T | undefined;
  error: boolean;
}

/**
 * Dexie `liveQuery()` resolves its source with `Promise.resolve()`, so an
 * observable-returning service method passed straight into `useLiveQuery`
 * would emit the observable itself. This binds those streams properly.
 */
export function useSocialStream<T>(source: Observable<T> | null, initial?: T): StreamState<T> {
  const [state, setState] = useState<StreamState<T>>({
    data: initial,
    error: false,
  });

  useEffect(() => {
    if (!source) return undefined;
    let active = true;
    const sub = source.subscribe({
      next: (value) => {
        if (active) setState({ data: value as T, error: false });
      },
      error: () => {
        if (active) setState((prev) => ({ data: prev.data, error: true }));
      },
    });
    return () => {
      active = false;
      sub.unsubscribe();
    };
  }, [source]);

  return state;
}

export function useOwnedEvents(ownerId: string | null | undefined): StreamState<Event[]> {
  const source = useMemo(
    () => (ownerId ? eventService.eventsByOwner(ownerId) : null),
    [ownerId],
  );
  return useSocialStream<Event[]>(source);
}

export function useBookings(userId: string | null | undefined): StreamState<Booking[]> {
  const source = useMemo(
    () => (userId ? registrationService.bookingsForUser(userId) : null),
    [userId],
  );
  return useSocialStream<Booking[]>(source);
}

export function useUniqueBookingEventIds(bookings: Booking[] | undefined): string[] {
  return useMemo(() => {
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const booking of bookings ?? []) {
      if (booking.eventId === '' || seen.has(booking.eventId)) continue;
      seen.add(booking.eventId);
      ids.push(booking.eventId);
    }
    return ids;
  }, [bookings]);
}

export function useEventsByIds(ids: string[]): StreamState<Event[]> {
  const key = ids.join(',');
  const result = useLive<Event[]>(
    async () => {
      const events: Event[] = [];
      const wanted = key === '' ? [] : key.split(',');
      for (const eventId of wanted) {
        const row = await db.events.get(eventId);
        if (row) events.push(Event.fromMap(eventId, row));
      }
      return events;
    },
    [key],
  );
  return { data: result.data, error: result.error !== undefined };
}

export function useUserRow(targetUid: string | null | undefined): User | null | undefined {
  return useLiveQuery<User | null>(
    async () => {
      if (!targetUid) return null;
      const row = await db.users.get(targetUid);
      return row ? User.fromMap(targetUid, row) : null;
    },
    [targetUid],
  );
}

export function useFollowProfiles(
  targetUid: string | null | undefined,
  mode: 'followers' | 'following',
): StreamState<User[]> {
  const source = useMemo(() => {
    if (!targetUid) return null;
    return mode === 'followers'
      ? followService.followerProfiles(targetUid)
      : followService.followingProfiles(targetUid);
  }, [targetUid, mode]);
  return useSocialStream<User[]>(source);
}

export function useIsFollowing(
  followerId: string | null | undefined,
  targetUserId: string | null | undefined,
): boolean {
  const source = useMemo(() => {
    if (!followerId || !targetUserId) return null;
    return followService.isFollowingStream(followerId, targetUserId);
  }, [followerId, targetUserId]);
  return useSocialStream<boolean>(source, false).data ?? false;
}

export function useNotifications(uid: string | null | undefined): StreamState<Notification[]> {
  const source = useMemo(() => (uid ? notificationService.notificationsForUser(uid) : null), [uid]);
  return useSocialStream<Notification[]>(source);
}

export function useProfilePosts(
  authorId: string | null | undefined,
  viewerUid: string | null | undefined,
): StreamState<Post[]> {
  const source = useMemo(
    () => (authorId ? postService.postsByAuthor(authorId, viewerUid) : null),
    [authorId, viewerUid],
  );
  return useSocialStream<Post[]>(source);
}

export function useOrganizerReviews(
  organizerId: string | null | undefined,
): StreamState<Review[]> {
  const source = useMemo(
    () => (organizerId ? reviewService.reviewsForOrganizer(organizerId) : null),
    [organizerId],
  );
  return useSocialStream<Review[]>(source);
}

export function useChats(uid: string | null | undefined): StreamState<Chat[]> {
  const source = useMemo(() => (uid ? chatService.chatsForUser(uid) : null), [uid]);
  return useSocialStream<Chat[]>(source);
}

export interface ChatMeta {
  title: string;
  coverUrl: string;
  lastMessage: Message | null;
  senderName: string;
  unread: boolean;
  unreadCount: number;
  muted: boolean;
  archived: boolean;
  readByAll: boolean;
  peerId?: string;
  isDirect: boolean;
  memberCount: number;
  online: boolean;
  /** Username of the direct peer (for profile links). */
  peerUsername: string;
}

export function useChatMeta(
  chats: Chat[] | undefined,
  uid: string | null | undefined,
): Record<string, ChatMeta> {
  const result = useLive<Record<string, ChatMeta>>(
    async () => {
      const out: Record<string, ChatMeta> = {};
      if (!uid) return out;
      const messageRows = await db.messages.toArray();
      const messageById = new Map<string, Record<string, unknown>>();
      for (const row of messageRows) messageById.set(String(row.id ?? ''), row);
      for (const chat of chats ?? []) {
        const [
          eventTitle,
          eventCover,
          lastMessage,
          unreadCount,
          muted,
          archived,
          chatRow,
        ] = await Promise.all([
          chatService.eventTitleForChat(chat.id),
          chatService.eventCoverForChat(chat.id),
          chatService.lastMessageForChat(chat.id, uid),
          chatService.unreadCount(chat.id, uid),
          chatService.isMuted(chat.id, uid),
          chatService.isArchived(chat.id, uid),
          db.chats.get(chat.id),
        ]);
        const members = new Set<string>(
          Array.isArray(chatRow?.memberIds) ? (chatRow.memberIds as string[]) : [],
        );
        if (Array.isArray(chatRow?.attendeeIds)) {
          for (const member of chatRow.attendeeIds as unknown[]) {
            if (typeof member === 'string') members.add(member);
          }
        }
        if (typeof chatRow?.organizerId === 'string' && chatRow.organizerId) {
          members.add(chatRow.organizerId);
        }
        const allMembers = [...members];
        const recipients = allMembers.filter((member) => member !== uid);
        const isDirect = chatRow?.type === 'direct';
        const peerId = isDirect ? recipients[0] : undefined;
        let title = eventTitle ?? 'Event chat';
        let coverUrl = eventCover;
        let peerUsername = '';
        if (isDirect) {
          const peer = peerId ? await db.users.get(peerId) : undefined;
          title =
            peer && typeof peer.name === 'string' && peer.name.trim().length > 0
              ? peer.name
              : 'Direct message';
          coverUrl = peer && typeof peer.avatarUrl === 'string' ? peer.avatarUrl : '';
          peerUsername = peer && typeof peer.username === 'string' ? peer.username : '';
        }
        const rawLast = lastMessage ? messageById.get(lastMessage.id) : undefined;
        const readBy = Array.isArray(rawLast?.readBy) ? (rawLast.readBy as string[]) : [];
        const readByAll =
          lastMessage !== null &&
          lastMessage.senderId === uid &&
          recipients.length > 0 &&
          recipients.every((member) => readBy.includes(member));
        const presence = peerId
          ? await chatService.presenceFor([peerId])
          : {};
        out[chat.id] = {
          title,
          coverUrl,
          lastMessage,
          senderName: lastMessage
            ? await chatService.userName(lastMessage.senderId)
            : '',
          unread: unreadCount > 0,
          unreadCount,
          muted,
          archived,
          readByAll,
          peerId,
          isDirect,
          memberCount: allMembers.length,
          online: peerId ? presence[peerId] === true : false,
          peerUsername,
        };
      }
      return out;
    },
    [chats, uid],
  );
  return result.data ?? {};
}

export interface ThreadMessage {
  message: Message;
  pinned: boolean;
  readBy: string[];
  deliveredBy: string[];
  replyToMessageId?: string;
  replyToPreview?: string;
}

export function useThreadMessages(
  chatId: string | null | undefined,
  viewerId?: string | null,
): StreamState<ThreadMessage[]> {
  const result = useLive<ThreadMessage[]>(
    async () => {
      if (!chatId) return [];
      if (viewerId) {
        const chat = await db.chats.get(chatId);
        const members = new Set<string>(
          Array.isArray(chat?.memberIds) ? (chat.memberIds as string[]) : [],
        );
        if (Array.isArray(chat?.attendeeIds)) {
          for (const member of chat.attendeeIds as unknown[]) {
            if (typeof member === 'string') members.add(member);
          }
        }
        if (typeof chat?.organizerId === 'string' && chat.organizerId) {
          members.add(chat.organizerId);
        }
        if (!chat || !members.has(viewerId)) {
          throw new Error('You do not have access to this conversation.');
        }
      }
      const rows = await db.messages.toArray();
      const items = rows
        .filter((row) => row.chatId === chatId)
        .filter((row) => {
          if (row.status === 'failed' && viewerId && row.senderId !== viewerId) return false;
          return true;
        })
        .map((row) => ({
          message: Message.fromMap(String(row.id ?? ''), row),
          pinned: row.pinned === true,
          readBy: Array.isArray(row.readBy) ? (row.readBy as string[]) : [],
          deliveredBy: Array.isArray(row.deliveredBy) ? (row.deliveredBy as string[]) : [],
          replyToMessageId:
            typeof row.replyToMessageId === 'string' ? row.replyToMessageId : undefined,
          replyToPreview: typeof row.replyToPreview === 'string' ? row.replyToPreview : undefined,
        }));
      items.sort((a, b) => a.message.timestamp.getTime() - b.message.timestamp.getTime());
      return items;
    },
    [chatId, viewerId],
  );
  return { data: result.data, error: result.error !== undefined };
}

/** Live presence map for a set of user ids (heartbeat + demo fallback). */
export function usePresenceMap(uids: Array<string | null | undefined>): Record<string, boolean> {
  const key = useMemo(
    () => [...new Set(uids.filter((uid): uid is string => typeof uid === 'string' && uid.length > 0))].sort().join(','),
    [uids],
  );
  const result = useLive<Record<string, boolean>>(
    async () => {
      const ids = key === '' ? [] : key.split(',');
      if (ids.length === 0) return {};
      return chatService.presenceFor(ids);
    },
    [key],
  );
  return result.data ?? {};
}

/**
 * Active temporary statuses grouped by author for the viewer. Re-evaluates
 * once a minute so expired statuses drop out without polling the database.
 */
export function useStatusGroups(uid: string | null | undefined): StreamState<StatusAuthorGroup[]> {
  const now = useNow(60_000);
  const minute = Math.floor(now.getTime() / 60_000);
  const result = useLive<StatusAuthorGroup[]>(
    async () => {
      if (!uid) return [];
      return statusService.statusGroupsFor(uid, new Date());
    },
    [uid, minute],
  );
  return { data: result.data, error: result.error !== undefined };
}

export interface UserBrief {
  name: string;
  avatarUrl: string;
}

export function useUserDirectory(uids: string[]): Record<string, UserBrief> {
  const key = uids.join(',');
  const result = useLive<Record<string, UserBrief>>(
    async () => {
      const out: Record<string, UserBrief> = {};
      for (const userId of key === '' ? [] : key.split(',')) {
        const row = await db.users.get(userId);
        const name = row && typeof row.name === 'string' && row.name !== '' ? row.name : 'Unknown';
        const avatarUrl =
          row && typeof row.avatarUrl === 'string' ? row.avatarUrl : '';
        out[userId] = { name, avatarUrl };
      }
      return out;
    },
    [key],
  );
  return result.data ?? {};
}

export function useChatRow(
  chatId: string | null | undefined,
): Record<string, unknown> | null | undefined {
  return useLiveQuery(async () => (chatId ? chatService.getChat(chatId) : null), [chatId]);
}

export function useChatHeader(
  chatId: string | null | undefined,
  uid?: string | null,
): {
  title: string;
  coverUrl: string;
  peerId: string | null;
} {
  const header = useLive(
    async () => {
      const id = chatId ?? '';
      if (!id) return { title: 'Event chat', coverUrl: '', peerId: null as string | null };
      const row = await chatService.getChat(id);
      if (row?.type === 'direct') {
        const members = Array.isArray(row.memberIds)
          ? (row.memberIds as string[])
          : Array.isArray(row.attendeeIds)
            ? (row.attendeeIds as string[])
            : [];
        const peerId = members.find((member) => member !== uid) ?? null;
        if (peerId) {
          const peer = await db.users.get(peerId);
          return {
            title:
              peer && typeof peer.name === 'string' && peer.name.trim().length > 0
                ? peer.name
                : 'Direct message',
            coverUrl: peer && typeof peer.avatarUrl === 'string' ? peer.avatarUrl : '',
            peerId,
          };
        }
        return { title: 'Direct message', coverUrl: '', peerId: null };
      }
      const title = (await chatService.eventTitleForChat(id)) ?? 'Event chat';
      const coverUrl = await chatService.eventCoverForChat(id);
      return { title, coverUrl, peerId: null as string | null };
    },
    [chatId, uid],
  );
  return {
    title: header.data?.title ?? 'Event chat',
    coverUrl: header.data?.coverUrl ?? '',
    peerId: header.data?.peerId ?? null,
  };
}
