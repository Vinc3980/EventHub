import { liveQuery, type Observable } from 'dexie';
import { MESSAGE_DELAY_MS, PRESENCE_STALE_MS } from '../lib/constants';
import { id, nowIso } from '../lib/ids';
import {
  CHAT_ATTACHMENT_LIMITS,
  ChatAttachmentError,
  readChatAttachmentWithProgress,
  validateAttachmentList,
  validateAttachmentMeta,
  type ChatAttachmentLimits,
} from '../lib/chatMedia';
import { db } from '../db/db';
import { Chat, Message, type MessageAttachment } from '../models';
import { canMessage, canMessageRow, isBlockedEitherWay, isFollowing, isSuspendedRow } from './socialAccess';
import { notificationService } from './notificationService';

type Row = Record<string, unknown>;

export const CHAT_ACCESS_ERROR = 'You do not have access to this conversation.';
export const CHAT_ATTACHMENT_ACCESS_ERROR = 'You do not have access to this attachment.';
export const MAX_MESSAGE_TEXT_LENGTH = 10_000;

const isString = (value: unknown): value is string => typeof value === 'string';

const asStringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter(isString) : [];

const asRecord = (value: unknown): Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Row)
    : {};

const asCountMap = (value: unknown): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const [key, raw] of Object.entries(asRecord(value))) {
    const parsed = Number(raw);
    counts[key] = Number.isFinite(parsed) ? parsed : 0;
  }
  return counts;
};

const rowId = (row: Row): string => String(row.id ?? '');

const parseTime = (value: unknown): number => {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

const membersOf = (row: Row): string[] => {
  const members = new Set<string>(asStringList(row.memberIds));
  for (const member of asStringList(row.attendeeIds)) members.add(member);
  const organizerId = isString(row.organizerId) ? row.organizerId : '';
  if (organizerId !== '') members.add(organizerId);
  return [...members];
};

export function chatTypeOf(row: Row): 'direct' | 'group' {
  return row.type === 'direct' ? 'direct' : 'group';
}

/** Member list for a raw chat row (used by UI hooks + authorization). */
export function chatMemberIds(row: Row | null | undefined): string[] {
  return row ? membersOf(row) : [];
}

export function isChatMemberRow(row: Row | null | undefined, userId: string | null | undefined): boolean {
  if (!row || !userId) return false;
  return membersOf(row).includes(userId);
}

// ---------------------------------------------------------------------------
// Presence — heartbeat session rows (with a deterministic demo fallback for
// seeded accounts so the UI has online indicators without a real server).
// ---------------------------------------------------------------------------

const PRESENCE_PREFIX = 'presence:';

const presenceKey = (uid: string): string => `${PRESENCE_PREFIX}${uid}`;

export function deterministicDemoPresence(uid: string): boolean {
  if (uid.length === 0) return false;
  const knownOnline = new Set(['att-1', 'att-2', 'att-3', 'org-1', 'org-2']);
  if (knownOnline.has(uid)) return true;
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (Math.imul(hash, 31) + uid.charCodeAt(i)) >>> 0;
  }
  return hash % 3 !== 0;
}

export function isSeededDemoUid(uid: string): boolean {
  return /^(att|org)-\d+$/.test(uid) || uid === 'admin-1';
}

export interface UserSearchResult {
  uid: string;
  name: string;
  username: string;
  avatarUrl: string;
  bio: string;
  isFollowing: boolean;
}

export class ChatService {
  async findChatForEvent(eventId: string): Promise<string | null> {
    const rows = await db.chats.toArray();
    for (const row of rows) {
      if (row.eventId === eventId) return rowId(row);
    }
    return null;
  }

  async getChat(chatId: string): Promise<Row | null> {
    const row = await db.chats.get(chatId);
    return row ?? null;
  }

  async isChatMember(chatId: string, userId: string): Promise<boolean> {
    const row = await this.getChat(chatId);
    return isChatMemberRow(row, userId);
  }

  private async requireChatMember(chatId: string, userId: string): Promise<Row> {
    const chat = await this.getChat(chatId);
    if (!chat || !userId || !membersOf(chat).includes(userId)) {
      throw new Error(CHAT_ACCESS_ERROR);
    }
    return chat;
  }

  async ensureChatForEvent(opts: {
    eventId: string;
    userId: string;
    ownerId?: string | null;
  }): Promise<string> {
    const { eventId, userId } = opts;
    const ownerId = opts.ownerId ?? null;
    const existingId = await this.findChatForEvent(eventId);
    if (existingId !== null) {
      const chat = await this.getChat(existingId);
      if (chat !== null) {
        const members = new Set(membersOf(chat));
        members.add(userId);
        const organizerId = isString(chat.organizerId) ? chat.organizerId : '';
        const organizer = organizerId !== '' ? organizerId : userId;
        await db.chats.put({
          ...chat,
          memberIds: [...members],
          organizerId: organizer,
          attendeeIds: [...members].filter((member) => member !== organizer),
          hiddenBy: asStringList(chat.hiddenBy).filter((member) => member !== userId),
        });
        return existingId;
      }
    }
    const chatId = id('chat');
    const organizer = ownerId !== null && ownerId !== '' ? ownerId : userId;
    const members = new Set<string>();
    if (ownerId !== null && ownerId !== '') members.add(ownerId);
    members.add(userId);
    const chat = new Chat({
      id: chatId,
      eventId,
      organizerId: organizer,
      attendeeIds: [...members].filter((member) => member !== organizer),
    });
    await db.chats.put({
      ...chat.toMap(),
      id: chatId,
      memberIds: [...members],
      type: 'group',
      createdBy: ownerId ?? userId,
      readOnly: false,
      lastReadAt: {},
      mutedBy: [],
      archivedBy: [],
      hiddenBy: [],
    });
    return chatId;
  }

  /**
   * Finds (or creates) the single direct conversation between two accounts.
   * Enforces message permissions, blocking and suspension. Reuses any existing
   * direct chat between the same pair so duplicate threads never accumulate.
   */
  async ensureDirectChat(me: string, target: string): Promise<string> {
    if (!me || !target || me === target) {
      throw new Error('You cannot message this account.');
    }
    if (!(await canMessage(me, target))) {
      throw new Error('You cannot message this account.');
    }
    const rows = await db.chats.toArray();
    for (const row of rows) {
      if (chatTypeOf(row) !== 'direct') continue;
      const members = membersOf(row);
      if (members.length === 2 && members.includes(me) && members.includes(target)) {
        const chatId = rowId(row);
        const hiddenBy = asStringList(row.hiddenBy);
        if (hiddenBy.includes(me)) {
          await db.chats.put({
            ...row,
            hiddenBy: hiddenBy.filter((member) => member !== me),
          });
        }
        return chatId;
      }
    }
    const sorted = [me, target].sort();
    const chatId = `chat_direct_${sorted.join('_')}`;
    const existing = await db.chats.get(chatId);
    if (existing) return chatId;
    const chat = new Chat({
      id: chatId,
      eventId: '',
      organizerId: me,
      attendeeIds: [target],
      lastMessage: '',
      lastMessageAt: new Date(),
      unreadCounts: {},
    });
    await db.chats.put({
      ...chat.toMap(),
      id: chatId,
      type: 'direct',
      memberIds: [me, target],
      createdBy: me,
      readOnly: false,
      lastReadAt: {},
      mutedBy: [],
      archivedBy: [],
      hiddenBy: [],
    });
    return chatId;
  }

  async directPeerIdForChat(chatId: string, userId: string): Promise<string | null> {
    const chat = await db.chats.get(chatId);
    if (!chat || chatTypeOf(chat) !== 'direct') return null;
    return membersOf(chat).find((member) => member !== userId) ?? null;
  }

  chatsForUser(userId: string): Observable<Chat[]> {
    return liveQuery(async () => {
      const rows = await db.chats.toArray();
      const messageRows = await db.messages.toArray();
      const latestByChat = new Map<string, number>();
      for (const row of messageRows) {
        const chatId = isString(row.chatId) ? row.chatId : '';
        if (chatId === '') continue;
        // Failed offline messages are only visible to their sender.
        if (row.status === 'failed' && row.senderId !== userId) continue;
        const time = parseTime(row.timestamp);
        if (time > (latestByChat.get(chatId) ?? 0)) latestByChat.set(chatId, time);
      }
      const chatRows = rows.filter((row) => {
        if (!membersOf(row).includes(userId)) return false;
        return !asStringList(row.hiddenBy).includes(userId);
      });
      const chats = chatRows.map((row) => Chat.fromMap(rowId(row), row));
      const latestTime = (chat: Chat): number => {
        const row = chatRows.find((candidate) => rowId(candidate) === chat.id);
        return Math.max(
          latestByChat.get(chat.id) ?? 0,
          parseTime(chat.lastMessageAt),
          parseTime(row?.createdAt),
        );
      };
      chats.sort((a, b) => {
        const diff = latestTime(b) - latestTime(a);
        if (diff !== 0) return diff;
        return a.id.localeCompare(b.id);
      });
      return chats;
    });
  }

  async lastMessageForChat(chatId: string, viewerId?: string): Promise<Message | null> {
    const rows = await db.messages.toArray();
    let latest: Message | null = null;
    for (const row of rows) {
      if (row.chatId !== chatId) continue;
      if (row.status === 'failed' && viewerId !== undefined && row.senderId !== viewerId) continue;
      const message = Message.fromMap(rowId(row), row);
      if (latest === null || message.timestamp.getTime() > latest.timestamp.getTime()) {
        latest = message;
      }
    }
    return latest;
  }

  // -------------------------------------------------------------------------
  // Read / delivery receipts
  // -------------------------------------------------------------------------

  async markDelivered(chatId: string, userId: string): Promise<void> {
    const chat = await this.requireChatMember(chatId, userId);
    const rows = await db.messages.toArray();
    for (const row of rows) {
      if (row.chatId !== chatId || row.senderId === userId) continue;
      if (row.status === 'failed' || row.deletedAt) continue;
      const deliveredBy = asStringList(row.deliveredBy);
      if (deliveredBy.includes(userId)) continue;
      deliveredBy.push(userId);
      await db.messages.put({ ...row, deliveredBy });
    }
    const unreadCounts = asCountMap(chat.unreadCounts);
    if ((unreadCounts[userId] ?? 0) !== 0) {
      unreadCounts[userId] = 0;
      await db.chats.put({ ...chat, unreadCounts });
    }
  }

  /** Marks every incoming message across the user's visible chats as delivered. */
  async markAllDelivered(userId: string): Promise<void> {
    const rows = await db.chats.toArray();
    for (const row of rows) {
      if (!membersOf(row).includes(userId)) continue;
      if (asStringList(row.hiddenBy).includes(userId)) continue;
      await this.markDelivered(rowId(row), userId);
    }
  }

  async markRead(chatId: string, userId: string): Promise<void> {
    const chat = await this.requireChatMember(chatId, userId);
    const lastReadAt: Record<string, unknown> = { ...asRecord(chat.lastReadAt) };
    lastReadAt[userId] = nowIso();
    const unreadCounts = asCountMap(chat.unreadCounts);
    unreadCounts[userId] = 0;
    await db.chats.put({ ...chat, lastReadAt, unreadCounts });
  }

  async markThreadRead(chatId: string, userId: string): Promise<void> {
    const chat = await this.requireChatMember(chatId, userId);
    const rows = await db.messages.toArray();
    for (const row of rows) {
      if (row.chatId !== chatId || row.senderId === userId) continue;
      if (row.status === 'failed') continue;
      const readBy = asStringList(row.readBy);
      const deliveredBy = asStringList(row.deliveredBy);
      const needsRead = !readBy.includes(userId);
      const needsDelivery = !deliveredBy.includes(userId);
      if (!needsRead && !needsDelivery) continue;
      if (needsRead) readBy.push(userId);
      if (needsDelivery) deliveredBy.push(userId);
      await db.messages.put({ ...row, readBy, deliveredBy });
    }
    const lastReadAt: Record<string, unknown> = { ...asRecord(chat.lastReadAt) };
    lastReadAt[userId] = nowIso();
    const unreadCounts = asCountMap(chat.unreadCounts);
    unreadCounts[userId] = 0;
    await db.chats.put({ ...chat, lastReadAt, unreadCounts });
  }

  async unreadCount(chatId: string, userId: string): Promise<number> {
    const chat = await this.getChat(chatId);
    if (!chat || !membersOf(chat).includes(userId)) return 0;
    const lastReadAt = asRecord(chat.lastReadAt);
    const rawReadTime = lastReadAt[userId];
    const readTime = parseTime(rawReadTime);
    const rows = await db.messages.toArray();
    let count = 0;
    for (const row of rows) {
      if (row.chatId !== chatId) continue;
      if (row.senderId === userId) continue;
      if (row.status === 'failed' || row.deletedAt) continue;
      if (asStringList(row.readBy).includes(userId)) continue;
      if (readTime > 0 && parseTime(row.timestamp) <= readTime) continue;
      count += 1;
    }
    return count;
  }

  async hasUnread(chatId: string, userId: string): Promise<boolean> {
    return (await this.unreadCount(chatId, userId)) > 0;
  }

  // -------------------------------------------------------------------------
  // Mute / archive / hide (per-user flags, history preserved for everyone)
  // -------------------------------------------------------------------------

  async toggleMute(chatId: string, userId: string): Promise<void> {
    const chat = await this.requireChatMember(chatId, userId);
    const mutedBy = asStringList(chat.mutedBy);
    const index = mutedBy.indexOf(userId);
    if (index >= 0) {
      mutedBy.splice(index, 1);
    } else {
      mutedBy.push(userId);
    }
    await db.chats.put({ ...chat, mutedBy, isMuted: mutedBy.includes(userId) });
  }

  async isMuted(chatId: string, userId: string): Promise<boolean> {
    const chat = await this.getChat(chatId);
    if (chat === null) return false;
    const mutedBy = asStringList(chat.mutedBy);
    if (mutedBy.includes(userId)) return true;
    return mutedBy.length === 0 && chat.isMuted === true;
  }

  async setArchived(chatId: string, userId: string, archived: boolean): Promise<void> {
    const chat = await this.requireChatMember(chatId, userId);
    const archivedBy = asStringList(chat.archivedBy);
    const next = archived
      ? archivedBy.includes(userId)
        ? archivedBy
        : [...archivedBy, userId]
      : archivedBy.filter((member) => member !== userId);
    await db.chats.put({ ...chat, archivedBy: next });
  }

  async isArchived(chatId: string, userId: string): Promise<boolean> {
    const chat = await this.getChat(chatId);
    if (!chat) return false;
    return asStringList(chat.archivedBy).includes(userId);
  }

  /** Deletes/hides a conversation from one user's list; history stays intact. */
  async hideConversation(chatId: string, userId: string): Promise<void> {
    const chat = await this.requireChatMember(chatId, userId);
    const hiddenBy = asStringList(chat.hiddenBy);
    if (!hiddenBy.includes(userId)) hiddenBy.push(userId);
    await db.chats.put({ ...chat, hiddenBy });
  }

  async unhideConversation(chatId: string, userId: string): Promise<void> {
    const chat = await this.requireChatMember(chatId, userId);
    const hiddenBy = asStringList(chat.hiddenBy).filter((member) => member !== userId);
    await db.chats.put({ ...chat, hiddenBy });
  }

  // -------------------------------------------------------------------------
  // Event / profile helpers
  // -------------------------------------------------------------------------

  async eventTitleForChat(chatId: string): Promise<string | null> {
    const chat = await this.getChat(chatId);
    if (chat === null) return null;
    if (!isString(chat.eventId)) return null;
    const event = await db.events.get(chat.eventId);
    if (!event) return null;
    return isString(event.title) ? event.title : null;
  }

  async eventCoverForChat(chatId: string): Promise<string> {
    const chat = await this.getChat(chatId);
    if (chat === null) return '';
    if (!isString(chat.eventId)) return '';
    const event = await db.events.get(chat.eventId);
    if (!event) return '';
    return isString(event.coverImageUrl) ? event.coverImageUrl : '';
  }

  async userName(uid: string): Promise<string> {
    const user = await db.users.get(uid);
    if (!user) return 'Unknown';
    return isString(user.name) ? user.name : 'Unknown';
  }

  async userAvatarUrl(uid: string): Promise<string> {
    const user = await db.users.get(uid);
    if (!user) return '';
    return isString(user.avatarUrl) ? user.avatarUrl : '';
  }

  async togglePin(messageId: string, actorId?: string): Promise<boolean> {
    const message = await db.messages.get(messageId);
    if (!message) throw new Error('Message not found.');
    if (actorId !== undefined) {
      const chat = await this.getChat(String(message.chatId ?? ''));
      if (!isChatMemberRow(chat, actorId)) throw new Error(CHAT_ACCESS_ERROR);
    }
    const next = !(message.pinned === true);
    await db.messages.put({ ...message, pinned: next });
    return next;
  }

  // -------------------------------------------------------------------------
  // Sending / retry / validation
  // -------------------------------------------------------------------------

  async canSendToChat(
    chatId: string,
    userId: string,
  ): Promise<{ allowed: boolean; reason: string }> {
    const chat = await this.getChat(chatId);
    if (!chat) return { allowed: false, reason: 'Conversation not found.' };
    if (!userId || !membersOf(chat).includes(userId)) {
      return { allowed: false, reason: CHAT_ACCESS_ERROR };
    }
    if (chat.readOnly === true) {
      return { allowed: false, reason: 'This conversation is read-only.' };
    }
    const sender = await db.users.get(userId);
    if (sender && isSuspendedRow(sender)) {
      return { allowed: false, reason: 'Your account is suspended.' };
    }
    if (chatTypeOf(chat) === 'direct') {
      const peer = membersOf(chat).find((member) => member !== userId) ?? '';
      if (!peer) return { allowed: false, reason: 'You cannot message this account.' };
      const allowed = await canMessage(userId, peer);
      if (!allowed) return { allowed: false, reason: 'You cannot message this account.' };
    }
    return { allowed: true, reason: '' };
  }

  private validateMessageContent(
    message: Pick<Message, 'text' | 'attachments'>,
  ): { text: string; attachments: MessageAttachment[]; hasContent: boolean } {
    const text = typeof message.text === 'string' ? message.text : '';
    if (text.length > MAX_MESSAGE_TEXT_LENGTH) {
      throw new Error(`Messages can be at most ${MAX_MESSAGE_TEXT_LENGTH} characters.`);
    }
    const attachments = validateAttachmentList(message.attachments ?? [], CHAT_ATTACHMENT_LIMITS);
    if (text.trim().length === 0 && attachments.length === 0) {
      throw new Error('Message cannot be empty.');
    }
    return { text, attachments, hasContent: true };
  }

  private async validateReplyTarget(chatId: string, replyToMessageId: string | undefined): Promise<void> {
    if (!replyToMessageId) return;
    const target = await db.messages.get(replyToMessageId);
    if (!target || target.chatId !== chatId) {
      throw new Error('The replied message is no longer available.');
    }
  }

  private scheduleSentTransition(messageId: string): void {
    setTimeout(() => {
      void db.messages
        .get(messageId)
        .then(async (row) => {
          if (!row || row.status !== 'sending') return;
          await db.messages.update(messageId, { status: 'sent' });
        })
        .catch(() => undefined);
    }, MESSAGE_DELAY_MS);
  }

  private async resolveChatTitle(chat: Row, senderName: string): Promise<string> {
    if (chatTypeOf(chat) === 'direct') return senderName;
    if (isString(chat.eventId) && chat.eventId.length > 0) {
      const event = await db.events.get(chat.eventId);
      return isString(event?.title) ? event.title : 'Event chat';
    }
    return 'New message';
  }

  private async applyMessageSideEffects(
    chat: Row,
    message: Message,
    preview: string,
  ): Promise<void> {
    const chatId = rowId(chat);
    const unreadCounts = asCountMap(chat.unreadCounts);
    const archivedBy = asStringList(chat.archivedBy);
    const hiddenBy = asStringList(chat.hiddenBy);
    for (const member of membersOf(chat)) {
      if (member === message.senderId || member === '') continue;
      if (hiddenBy.includes(member)) continue;
      unreadCounts[member] = (unreadCounts[member] ?? 0) + 1;
    }
    await db.chats.put({
      ...chat,
      lastMessage: preview,
      lastMessageAt: message.timestamp.toISOString(),
      unreadCounts,
      archivedBy: archivedBy.filter((member) => member !== message.senderId),
    });

    const sender = await db.users.get(message.senderId);
    const senderName =
      sender && isString(sender.name) && sender.name.trim().length > 0
        ? sender.name.trim()
        : 'Someone';
    const chatTitle = await this.resolveChatTitle(chat, senderName);
    const excerpt = preview.length > 120 ? `${preview.slice(0, 120)}...` : preview;
    for (const member of membersOf(chat)) {
      if (member === message.senderId || member === '') continue;
      if (hiddenBy.includes(member)) continue;
      const recipient = await db.users.get(member);
      if (!recipient) continue;
      if (recipient.messageNotifsEnabled === false) continue;
      if (isBlockedEitherWay(sender, recipient)) continue;
      await notificationService.saveLocal({
        uid: member,
        type: 'new_chat_message',
        title:
          chatTypeOf(chat) === 'direct'
            ? `New message from ${senderName}`
            : `New message in ${chatTitle}`,
        body: excerpt,
        actorId: message.senderId,
        targetType: 'conversation',
        targetId: chatId,
        conversationId: chatId,
        referenceId: chatId,
      });
    }
  }

  async sendMessage(chatId: string, message: Message): Promise<string> {
    const permission = await this.canSendToChat(chatId, message.senderId);
    if (!permission.allowed) throw new Error(permission.reason);
    const chat = await this.requireChatMember(chatId, message.senderId);
    const { text, attachments } = this.validateMessageContent(message);
    await this.validateReplyTarget(chatId, message.replyToMessageId);
    const messageId = id('msg');
    const timestamp = message.timestamp instanceof Date ? message.timestamp : new Date();
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const baseMessage = new Message({
      ...message,
      id: messageId,
      chatId,
      senderId: message.senderId,
      text,
      timestamp,
      status: offline ? 'failed' : 'sending',
      attachments,
    });
    const row: Row = {
      ...baseMessage.toMap(),
      id: messageId,
      chatId,
      senderId: message.senderId,
      text,
      timestamp: timestamp.toISOString(),
      status: offline ? 'failed' : 'sending',
      clientId: message.clientId ?? id('clt'),
      attachments,
      deliveredBy: [],
      readBy: [],
    };
    await db.messages.put(row);
    const preview = this.previewText(baseMessage);
    if (offline) {
      // Not delivered yet: update the sender's preview only; no unread/notification side effects.
      const archivedBy = asStringList(chat.archivedBy).filter((member) => member !== message.senderId);
      await db.chats.put({
        ...chat,
        lastMessage: preview,
        lastMessageAt: timestamp.toISOString(),
        archivedBy,
      });
      return messageId;
    }
    await this.applyMessageSideEffects(chat, baseMessage, preview);
    this.scheduleSentTransition(messageId);
    return messageId;
  }

  async retryMessage(messageId: string, senderId: string): Promise<void> {
    const row = await db.messages.get(messageId);
    if (!row) throw new Error('Message not found.');
    if (row.senderId !== senderId) throw new Error('You can only retry your own messages.');
    if (row.status !== 'failed') return;
    const chatId = String(row.chatId ?? '');
    const permission = await this.canSendToChat(chatId, senderId);
    if (!permission.allowed) throw new Error(permission.reason);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('You are offline. Reconnect and try again.');
    }
    const chat = await this.requireChatMember(chatId, senderId);
    const rawAttachments = Array.isArray(row.attachments) ? row.attachments : [];
    const attachments = validateAttachmentList(rawAttachments, CHAT_ATTACHMENT_LIMITS);
    const text = typeof row.text === 'string' ? row.text : '';
    if (text.trim().length === 0 && attachments.length === 0) {
      throw new Error('Message cannot be empty.');
    }
    const timestamp = new Date();
    const updated: Row = {
      ...row,
      status: 'sending',
      timestamp: timestamp.toISOString(),
      attachments,
      deliveredBy: [],
      readBy: [],
    };
    await db.messages.put(updated);
    const message = Message.fromMap(messageId, updated);
    const preview = this.previewText(message);
    await this.applyMessageSideEffects(chat, message, preview);
    this.scheduleSentTransition(messageId);
  }

  /** Retries all failed outgoing messages for a reconnecting user. */
  async retryPendingMessages(userId: string): Promise<number> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
    const rows = await db.messages.toArray();
    let retried = 0;
    for (const row of rows) {
      if (row.senderId !== userId || row.status !== 'failed') continue;
      try {
        await this.retryMessage(rowId(row), userId);
        retried += 1;
      } catch {
        // Leave the message failed; the user can retry manually.
      }
    }
    return retried;
  }

  async forwardMessage(
    messageId: string,
    userId: string,
    targetChatIds: string[],
  ): Promise<string[]> {
    const source = await db.messages.get(messageId);
    if (!source) throw new Error('Message not found.');
    const sourceChat = await this.getChat(String(source.chatId ?? ''));
    if (!isChatMemberRow(sourceChat, userId)) throw new Error(CHAT_ACCESS_ERROR);
    if (source.deletedAt) throw new Error('Deleted messages cannot be forwarded.');
    const targets = [...new Set(targetChatIds.filter((chatId) => chatId.length > 0))];
    if (targets.length === 0) throw new Error('Choose a conversation to forward to.');
    for (const targetId of targets) {
      const permission = await this.canSendToChat(targetId, userId);
      if (!permission.allowed) throw new Error(permission.reason);
    }
    const sourceAttachments = validateAttachmentList(
      Array.isArray(source.attachments) ? source.attachments : [],
      CHAT_ATTACHMENT_LIMITS,
    );
    const forwardedFromName = await this.userName(String(source.senderId ?? ''));
    const sourceText = typeof source.text === 'string' ? source.text : '';
    const created: string[] = [];
    for (const targetId of targets) {
      const forwarded = new Message({
        id: '',
        chatId: targetId,
        senderId: userId,
        text: sourceText,
        timestamp: new Date(),
        status: 'sending',
        attachments: sourceAttachments.map((att) => ({
          ...att,
          id: id('att'),
        })),
        forwardedFromName,
      });
      created.push(await this.sendMessage(targetId, forwarded));
    }
    return created;
  }

  previewText(message: Pick<Message, 'text' | 'attachments' | 'deletedAt'>): string {
    if (message.deletedAt) return 'Message deleted';
    const text = (message.text ?? '').trim();
    if (text) return text;
    const atts = message.attachments ?? [];
    if (atts.length === 0) return '';
    if (atts.length === 1) {
      const a = atts[0];
      if (a.kind === 'image') return 'Photo';
      if (a.kind === 'video') return 'Video';
      return a.name || 'Document';
    }
    return `${atts.length} attachments`;
  }

  private async refreshChatPreview(chatId: string): Promise<void> {
    const chat = await this.getChat(chatId);
    if (!chat) return;
    const latest = await this.lastMessageForChat(chatId);
    if (!latest) {
      await db.chats.put({ ...chat, lastMessage: '' });
      return;
    }
    await db.chats.put({
      ...chat,
      lastMessage: this.previewText(latest),
      lastMessageAt: latest.timestamp.toISOString(),
    });
  }

  async editMessage(messageId: string, senderId: string, text: string): Promise<void> {
    const row = await db.messages.get(messageId);
    if (!row || row.senderId !== senderId) throw new Error('You can only edit your own messages.');
    if (row.deletedAt) throw new Error('This message has been deleted.');
    await this.requireChatMember(String(row.chatId ?? ''), senderId);
    const trimmed = text.trim();
    if (!trimmed) throw new Error('Message cannot be empty.');
    if (trimmed.length > MAX_MESSAGE_TEXT_LENGTH) {
      throw new Error(`Messages can be at most ${MAX_MESSAGE_TEXT_LENGTH} characters.`);
    }
    await db.messages.put({ ...row, text: trimmed, editedAt: new Date().toISOString() });
    await this.refreshChatPreview(String(row.chatId ?? ''));
  }

  async deleteMessage(messageId: string, senderId: string): Promise<void> {
    const row = await db.messages.get(messageId);
    if (!row || row.senderId !== senderId) throw new Error('You can only delete your own messages.');
    await this.requireChatMember(String(row.chatId ?? ''), senderId);
    await db.messages.put({
      ...row,
      text: '',
      attachments: [],
      deletedAt: new Date().toISOString(),
      editedAt: null,
      pinned: false,
    });
    await this.refreshChatPreview(String(row.chatId ?? ''));
  }

  // -------------------------------------------------------------------------
  // Secure reads / attachments
  // -------------------------------------------------------------------------

  messagesForChat(chatId: string, viewerId?: string): Observable<Message[]> {
    return liveQuery(async () => {
      if (viewerId !== undefined) {
        const chat = await db.chats.get(chatId);
        if (!chat || !viewerId || !membersOf(chat).includes(viewerId)) {
          throw new Error(CHAT_ACCESS_ERROR);
        }
      }
      const rows = await db.messages.toArray();
      const messages = rows
        .filter((row) => {
          if (row.chatId !== chatId) return false;
          if (
            row.status === 'failed' &&
            viewerId !== undefined &&
            row.senderId !== viewerId
          ) {
            return false;
          }
          return true;
        })
        .map((row) => Message.fromMap(rowId(row), row));
      messages.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
      return messages;
    });
  }

  async authorizeAttachment(
    messageId: string,
    attachmentId: string,
    userId: string,
  ): Promise<MessageAttachment> {
    if (!userId) throw new Error(CHAT_ATTACHMENT_ACCESS_ERROR);
    const message = await db.messages.get(messageId);
    if (!message) throw new Error('Attachment not found.');
    const chat = await this.getChat(String(message.chatId ?? ''));
    if (!isChatMemberRow(chat, userId)) throw new Error(CHAT_ATTACHMENT_ACCESS_ERROR);
    if (message.deletedAt) throw new Error('This attachment is no longer available.');
    if (message.status === 'failed' && message.senderId !== userId) {
      throw new Error(CHAT_ATTACHMENT_ACCESS_ERROR);
    }
    const attachments = Array.isArray(message.attachments)
      ? (message.attachments as Array<Record<string, unknown>>)
      : [];
    const raw = attachments.find((att) => String(att.id ?? '') === attachmentId);
    if (!raw) throw new Error('Attachment not found.');
    return validateAttachmentMeta(raw as Partial<MessageAttachment> & Record<string, unknown>);
  }

  async prepareAttachment(
    file: File,
    onProgress?: (percent: number) => void,
    limits: ChatAttachmentLimits = CHAT_ATTACHMENT_LIMITS,
  ): Promise<MessageAttachment> {
    return readChatAttachmentWithProgress(file, onProgress, limits);
  }

  // -------------------------------------------------------------------------
  // User search / presence
  // -------------------------------------------------------------------------

  async searchUsers(
    query: string,
    viewerUid: string,
    limit = 20,
  ): Promise<UserSearchResult[]> {
    const needle = query.trim().toLowerCase();
    if (!viewerUid || needle.length === 0) return [];
    const [viewer, users, followRows] = await Promise.all([
      db.users.get(viewerUid),
      db.users.toArray(),
      db.follows.toArray(),
    ]);
    const following = new Set<string>();
    for (const row of followRows) {
      if (row.followerId === viewerUid && isString(row.followingId)) following.add(row.followingId);
    }
    const out: UserSearchResult[] = [];
    for (const row of users) {
      const uid = String(row.uid ?? '');
      if (uid === '' || uid === viewerUid) continue;
      const name = isString(row.name) ? row.name : '';
      const username = isString(row.username) ? row.username : '';
      const haystack = `${name} ${username}`.toLowerCase();
      if (!haystack.includes(needle)) continue;
      if (!canMessageRow(row, viewer, viewerUid, following.has(uid))) continue;
      out.push({
        uid,
        name: name.length > 0 ? name : 'EventHub user',
        username,
        avatarUrl: isString(row.avatarUrl) ? row.avatarUrl : '',
        bio: isString(row.bio) ? row.bio : '',
        isFollowing: following.has(uid),
      });
    }
    out.sort((a, b) => a.name.localeCompare(b.name));
    return out.slice(0, limit);
  }

  async touchPresence(uid: string): Promise<void> {
    if (!uid) return;
    await db.session.put({
      key: presenceKey(uid),
      value: { uid, lastSeen: nowIso() },
    });
  }

  async clearPresence(uid: string): Promise<void> {
    if (!uid) return;
    await db.session.delete(presenceKey(uid));
  }

  async presenceFor(
    uids: string[],
    now: Date = new Date(),
  ): Promise<Record<string, boolean>> {
    const out: Record<string, boolean> = {};
    for (const uid of new Set(uids.filter((entry) => entry.length > 0))) {
      const row = await db.session.get(presenceKey(uid));
      const value = asRecord(row?.value);
      const lastSeen = parseTime(value.lastSeen);
      const fresh = lastSeen > 0 && now.getTime() - lastSeen <= PRESENCE_STALE_MS;
      if (fresh) {
        out[uid] = true;
      } else if (isSeededDemoUid(uid)) {
        out[uid] = deterministicDemoPresence(uid);
      } else {
        out[uid] = false;
      }
    }
    return out;
  }

  async followingIds(followerId: string, targetId: string): Promise<boolean> {
    return isFollowing(followerId, targetId);
  }
}

export const chatService = new ChatService();

export { ChatAttachmentError };
