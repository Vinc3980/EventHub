import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../db/db';
import { Message, type MessageAttachment } from '../../models';
import { computeMessageStatus, replyPreviewFor, statusLabelFor } from '../../lib/chatDelivery';
import {
  clearChatDraft,
  draftKey,
  loadChatDraft,
  saveChatDraft,
} from '../../lib/chatDrafts';
import { CHAT_DRAFT_PREFIX, PRESENCE_STALE_MS } from '../../lib/constants';
import { firstValue, putUser } from '../../test/helpers';
import { resetDatabase } from '../../test/setup';
import {
  chatMemberIds,
  ChatService,
  CHAT_ACCESS_ERROR,
  CHAT_ATTACHMENT_ACCESS_ERROR,
  deterministicDemoPresence,
  isChatMemberRow,
  MAX_MESSAGE_TEXT_LENGTH,
} from '../chatService';

const PNG_URL = 'data:image/png;base64,iVBORw0KGgo=';
const PDF_URL = 'data:application/pdf;base64,JVBERi0xLjQ=';

const IMAGE_ATTACHMENT: MessageAttachment = {
  id: 'att-img',
  name: 'photo.png',
  url: PNG_URL,
  kind: 'image',
  mime: 'image/png',
  size: 120,
};

const DOC_ATTACHMENT: MessageAttachment = {
  id: 'att-doc',
  name: 'brief.pdf',
  url: PDF_URL,
  kind: 'document',
  mime: 'application/pdf',
  size: 240,
};

function setOnline(value: boolean): void {
  Object.defineProperty(window.navigator, 'onLine', {
    value,
    configurable: true,
  });
}

async function putChat(seed: {
  id: string;
  members: string[];
  type?: 'direct' | 'group';
  organizerId?: string;
  eventId?: string;
  readOnly?: boolean;
  unreadCounts?: Record<string, number>;
  mutedBy?: string[];
  archivedBy?: string[];
  hiddenBy?: string[];
  lastReadAt?: Record<string, string>;
  isMuted?: boolean;
  lastMessageAt?: string;
}): Promise<string> {
  await db.chats.put({
    id: seed.id,
    type: seed.type ?? 'group',
    eventId: seed.eventId ?? '',
    organizerId: seed.organizerId ?? seed.members[0] ?? '',
    attendeeIds: seed.members.slice(1),
    memberIds: seed.members,
    createdBy: seed.organizerId ?? seed.members[0] ?? '',
    lastMessage: '',
    lastMessageAt: seed.lastMessageAt ?? new Date('2026-10-01T10:00:00.000Z').toISOString(),
    createdAt: new Date('2026-09-01T10:00:00.000Z').toISOString(),
    unreadCounts: seed.unreadCounts ?? {},
    readOnly: seed.readOnly === true,
    lastReadAt: seed.lastReadAt ?? {},
    mutedBy: seed.mutedBy ?? [],
    archivedBy: seed.archivedBy ?? [],
    hiddenBy: seed.hiddenBy ?? [],
    isMuted: seed.isMuted ?? false,
  });
  return seed.id;
}

async function putMessage(seed: {
  id: string;
  chatId: string;
  senderId: string;
  text?: string;
  timestamp?: string;
  status?: string;
  attachments?: MessageAttachment[];
  deliveredBy?: string[];
  readBy?: string[];
  deletedAt?: string | null;
  editedAt?: string | null;
  pinned?: boolean;
  replyToMessageId?: string | null;
}): Promise<string> {
  await db.messages.put({
    id: seed.id,
    chatId: seed.chatId,
    senderId: seed.senderId,
    text: seed.text ?? '',
    timestamp: seed.timestamp ?? new Date('2026-10-01T10:00:00.000Z').toISOString(),
    status: seed.status ?? 'sent',
    attachments: seed.attachments ?? [],
    deliveredBy: seed.deliveredBy ?? [],
    readBy: seed.readBy ?? [],
    deletedAt: seed.deletedAt ?? null,
    editedAt: seed.editedAt ?? null,
    pinned: seed.pinned ?? false,
    replyToMessageId: seed.replyToMessageId ?? null,
  });
  return seed.id;
}

async function baseFixture(): Promise<void> {
  await putUser({ uid: 'u1', name: 'Ama Mensah' });
  await putUser({ uid: 'u2', name: 'Kofi Boateng' });
  await putUser({ uid: 'u3', name: 'Esi Owusu' });
  await putUser({ uid: 'outsider', name: 'Outside User' });
  await putChat({ id: 'group-1', members: ['u1', 'u2', 'u3'], organizerId: 'u1' });
  await putChat({ id: 'group-2', members: ['u1', 'u3'], organizerId: 'u3' });
  await putChat({ id: 'group-hidden', members: ['u2', 'u3'], organizerId: 'u2' });
}

function newMessage(chatId: string, senderId: string, text: string, extra: Partial<Message> = {}): Message {
  return new Message({ id: '', chatId, senderId, text, ...extra });
}

beforeEach(async () => {
  await resetDatabase();
  setOnline(true);
  window.localStorage.clear();
  await baseFixture();
});

afterEach(() => {
  setOnline(true);
  vi.restoreAllMocks();
});

describe('chatService — membership & conversation creation', () => {
  const service = new ChatService();

  it('exposes member helpers and enforces membership on reads/writes', async () => {
    const row = await service.getChat('group-1');
    expect(chatMemberIds(row).sort()).toEqual(['u1', 'u2', 'u3']);
    expect(isChatMemberRow(row, 'u1')).toBe(true);
    expect(isChatMemberRow(row, 'outsider')).toBe(false);
    expect(chatMemberIds(null)).toEqual([]);
    expect(await service.isChatMember('group-1', 'u1')).toBe(true);
    expect(await service.isChatMember('group-1', 'outsider')).toBe(false);

    await expect(service.markRead('group-1', 'outsider')).rejects.toThrow(CHAT_ACCESS_ERROR);
    await expect(service.markDelivered('group-1', 'outsider')).rejects.toThrow(CHAT_ACCESS_ERROR);
    await expect(service.toggleMute('group-1', 'outsider')).rejects.toThrow(CHAT_ACCESS_ERROR);
    await expect(service.setArchived('group-1', 'outsider', true)).rejects.toThrow(CHAT_ACCESS_ERROR);
    await expect(service.hideConversation('group-1', 'outsider')).rejects.toThrow(CHAT_ACCESS_ERROR);
    await expect(service.markThreadRead('group-1', 'outsider')).rejects.toThrow(CHAT_ACCESS_ERROR);
    await expect(service.sendMessage('group-1', newMessage('group-1', 'outsider', 'hi'))).rejects.toThrow(
      CHAT_ACCESS_ERROR,
    );
    await expect(firstValue(service.messagesForChat('group-1', 'outsider'))).rejects.toThrow(
      CHAT_ACCESS_ERROR,
    );
    const messages = await firstValue(service.messagesForChat('group-1', 'u1'));
    expect(messages).toEqual([]);
  });

  it('ensureDirectChat reuses a single direct thread and unhides it for the creator', async () => {
    const id = await service.ensureDirectChat('u1', 'u2');
    expect(id).toBe('chat_direct_u1_u2');
    const again = await service.ensureDirectChat('u2', 'u1');
    expect(again).toBe(id);
    const row = await service.getChat(id);
    expect(row?.type).toBe('direct');
    expect(chatMemberIds(row).sort()).toEqual(['u1', 'u2']);
    expect(await service.directPeerIdForChat(id, 'u1')).toBe('u2');
    expect(await service.directPeerIdForChat(id, 'u2')).toBe('u1');
    expect(await service.directPeerIdForChat(id, 'outsider')).toBe('u1');

    await service.hideConversation(id, 'u1');
    const hiddenChats = await firstValue(service.chatsForUser('u1'));
    expect(hiddenChats.map((chat) => chat.id)).not.toContain(id);
    expect((await service.getChat(id))?.hiddenBy).toContain('u1');

    await service.ensureDirectChat('u1', 'u2');
    expect((await service.getChat(id))?.hiddenBy).not.toContain('u1');
    expect((await service.getChat(id))?.hiddenBy).toEqual([]);
  });

  it('ensureDirectChat rejects self, blocked pairs, suspended accounts and nobody-permission', async () => {
    await expect(service.ensureDirectChat('u1', 'u1')).rejects.toThrow('You cannot message');
    await expect(service.ensureDirectChat('', 'u2')).rejects.toThrow('You cannot message');

    await putUser({ uid: 'blocker', blockedUids: ['u1'] });
    await expect(service.ensureDirectChat('u1', 'blocker')).rejects.toThrow('You cannot message');
    await expect(service.ensureDirectChat('blocker', 'u1')).rejects.toThrow('You cannot message');

    await db.users.put({ ...(await db.users.get('u3')!), suspended: true });
    await expect(service.ensureDirectChat('u1', 'u3')).rejects.toThrow('You cannot message');

    await putUser({ uid: 'closed' });
    await db.users.put({ ...(await db.users.get('closed')!), messagePermission: 'nobody' });
    await expect(service.ensureDirectChat('u1', 'closed')).rejects.toThrow('You cannot message');

    await putUser({ uid: 'followers-only' });
    await db.users.put({ ...(await db.users.get('followers-only')!), messagePermission: 'followers' });
    await expect(service.ensureDirectChat('u1', 'followers-only')).rejects.toThrow('You cannot message');
    await db.follows.put({
      id: 'u1_followers-only',
      followerId: 'u1',
      followingId: 'followers-only',
      createdAt: new Date().toISOString(),
    });
    await expect(service.ensureDirectChat('u1', 'followers-only')).resolves.toMatch(/^chat_direct_/);
  });

  it('ensureChatForEvent creates one event chat, adds members and unhides', async () => {
    const id = await service.ensureChatForEvent({ eventId: 'evt-1', userId: 'u1', ownerId: 'org-x' });
    expect(id).toMatch(/^chat-/);
    expect(await service.findChatForEvent('evt-1')).toBe(id);
    const row = await service.getChat(id);
    expect(chatMemberIds(row).sort()).toEqual(['org-x', 'u1']);
    expect(row?.type).toBe('group');

    // Adding a second member merges them into the same event chat.
    expect(await service.ensureChatForEvent({ eventId: 'evt-1', userId: 'u2', ownerId: 'org-x' })).toBe(id);
    expect(chatMemberIds(await service.getChat(id)).sort()).toEqual(['org-x', 'u1', 'u2']);

    // Re-joining after hiding unhides the conversation for that member.
    await service.hideConversation(id, 'u2');
    expect((await service.getChat(id))?.hiddenBy).toContain('u2');
    const again = await service.ensureChatForEvent({ eventId: 'evt-1', userId: 'u2', ownerId: 'org-x' });
    expect(again).toBe(id);
    const updated = await service.getChat(id);
    expect(chatMemberIds(updated).sort()).toEqual(['org-x', 'u1', 'u2']);
    expect(updated?.hiddenBy ?? []).not.toContain('u2');
  });

  it('chatsForUser sorts by latest activity, hides failed previews from others and respects hides', async () => {
    await putMessage({
      id: 'm-old',
      chatId: 'group-1',
      senderId: 'u2',
      text: 'older',
      timestamp: new Date('2026-10-01T10:00:00.000Z').toISOString(),
      readBy: ['u1', 'u3'],
    });
    await putMessage({
      id: 'm-new',
      chatId: 'group-2',
      senderId: 'u3',
      text: 'newer',
      timestamp: new Date('2026-10-03T10:00:00.000Z').toISOString(),
      readBy: ['u1'],
    });
    await putMessage({
      id: 'm-failed',
      chatId: 'group-1',
      senderId: 'u1',
      text: 'offline note',
      timestamp: new Date('2026-10-04T10:00:00.000Z').toISOString(),
      status: 'failed',
    });

    const u1Chats = await firstValue(service.chatsForUser('u1'));
    expect(u1Chats.map((chat) => chat.id)).toEqual(['group-1', 'group-2']);

    // u2 should not see u1's failed message affect ordering.
    const u2Chats = await firstValue(service.chatsForUser('u2'));
    expect(u2Chats.map((chat) => chat.id)).toEqual(['group-1', 'group-hidden']);
    const u2Last = await service.lastMessageForChat('group-1', 'u2');
    expect(u2Last?.text).toBe('older');
    const u1Last = await service.lastMessageForChat('group-1', 'u1');
    expect(u1Last?.text).toBe('offline note');

    await service.hideConversation('group-1', 'u1');
    const afterHide = await firstValue(service.chatsForUser('u1'));
    expect(afterHide.map((chat) => chat.id)).toEqual(['group-2']);
    // History for other members remains untouched.
    expect((await db.messages.get('m-old'))?.text).toBe('older');
    expect((await service.getChat('group-1'))?.hiddenBy).toEqual(['u1']);
    await service.unhideConversation('group-1', 'u1');
    expect((await firstValue(service.chatsForUser('u1'))).map((chat) => chat.id)).toEqual([
      'group-1',
      'group-2',
    ]);
  });
});

describe('chatService — sending, validation, offline retry & receipts', () => {
  const service = new ChatService();

  it('sendMessage validates content, stores the message and schedules sent transition', async () => {
    await expect(service.sendMessage('group-1', newMessage('group-1', 'u1', '   '))).rejects.toThrow(
      'Message cannot be empty.',
    );
    await expect(
      service.sendMessage('group-1', newMessage('group-1', 'u1', 'x'.repeat(MAX_MESSAGE_TEXT_LENGTH + 1))),
    ).rejects.toThrow('Messages can be at most');
    await expect(
      service.sendMessage('group-1', newMessage('group-1', 'u1', 'hi', { replyToMessageId: 'missing' })),
    ).rejects.toThrow('replied message');

    await putMessage({ id: 'target', chatId: 'group-1', senderId: 'u2', text: 'question' });
    const msgId = await service.sendMessage(
      'group-1',
      newMessage('group-1', 'u1', '  hello team  ', { status: 'sending', replyToMessageId: 'target' }),
    );
    const stored = await db.messages.get(msgId);
    expect(stored?.text).toBe('  hello team  ');
    expect(stored?.status).toBe('sending');
    expect(stored?.replyToMessageId).toBe('target');
    expect(stored?.deliveredBy).toEqual([]);
    expect(stored?.readBy).toEqual([]);

    const chat = await service.getChat('group-1');
    expect(chat?.lastMessage).toBe('hello team');
    expect(chat?.unreadCounts).toMatchObject({ u2: 1, u3: 1 });
    expect(chat?.unreadCounts).not.toHaveProperty('u1');

    const notifications = await db.notifications.toArray();
    const u2Notifs = notifications.filter((n) => n.userId === 'u2');
    expect(u2Notifs).toHaveLength(1);
    expect(u2Notifs[0].type).toBe('new_chat_message');
    expect(u2Notifs[0].conversationId).toBe('group-1');
    expect(notifications.filter((n) => n.userId === 'u1')).toHaveLength(0);

    await vi.waitFor(
      async () => {
        expect((await db.messages.get(msgId))?.status).toBe('sent');
      },
      { timeout: 2000, interval: 50 },
    );
  });

  it('does not notify blocked members and respects messageNotifsEnabled', async () => {
    await db.users.put({ ...(await db.users.get('u2')!), blockedUids: ['u1'] });
    await db.users.put({ ...(await db.users.get('u3')!), messageNotifsEnabled: false });
    await service.sendMessage('group-1', newMessage('group-1', 'u1', 'hello'));
    expect(await db.notifications.toArray()).toHaveLength(0);
    const chat = await service.getChat('group-1');
    // Unread count still increments for non-hidden members regardless of notifications.
    expect(chat?.unreadCounts).toMatchObject({ u2: 1, u3: 1 });
  });

  it('rejects read-only conversations and invalid attachments', async () => {
    await putChat({ id: 'readonly', members: ['u1', 'u2'], readOnly: true });
    await expect(service.sendMessage('readonly', newMessage('readonly', 'u1', 'hi'))).rejects.toThrow(
      'read-only',
    );
    expect(await service.canSendToChat('missing', 'u1')).toEqual({
      allowed: false,
      reason: 'Conversation not found.',
    });

    const dangerous = {
      id: 'bad',
      name: 'virus.exe',
      url: PNG_URL,
      kind: 'image',
      mime: 'image/png',
      size: 10,
    } as unknown as MessageAttachment;
    await expect(
      service.sendMessage('group-1', newMessage('group-1', 'u1', 'look', { attachments: [dangerous] })),
    ).rejects.toMatchObject({ code: 'dangerous' });

    const unsafeUrl = { ...IMAGE_ATTACHMENT, url: 'javascript:alert(1)' };
    await expect(
      service.sendMessage('group-1', newMessage('group-1', 'u1', 'look', { attachments: [unsafeUrl] })),
    ).rejects.toMatchObject({ code: 'unsafe-url' });

    // Allowed attachments persist and produce a sensible preview.
    const id = await service.sendMessage(
      'group-1',
      newMessage('group-1', 'u1', '', { attachments: [IMAGE_ATTACHMENT, DOC_ATTACHMENT] }),
    );
    const stored = await db.messages.get(id);
    expect(stored?.attachments).toHaveLength(2);
    expect((await service.getChat('group-1'))?.lastMessage).toBe('2 attachments');
  });

  it('offline sends persist as failed with no unread/notification side effects and retry later', async () => {
    setOnline(false);
    const failedId = await service.sendMessage(
      'group-1',
      newMessage('group-1', 'u1', 'sent later', { attachments: [IMAGE_ATTACHMENT] }),
    );
    const failed = await db.messages.get(failedId);
    expect(failed?.status).toBe('failed');
    const chat = await service.getChat('group-1');
    expect(chat?.lastMessage).toBe('sent later');
    expect(chat?.unreadCounts).toEqual({});
    expect(await db.notifications.toArray()).toHaveLength(0);

    // Failed messages are only visible to their sender.
    const senderView = await firstValue(service.messagesForChat('group-1', 'u1'));
    expect(senderView.map((m) => m.id)).toContain(failedId);
    const otherView = await firstValue(service.messagesForChat('group-1', 'u2'));
    expect(otherView.map((m) => m.id)).not.toContain(failedId);

    // Retry while still offline fails without changing state.
    await expect(service.retryMessage(failedId, 'u1')).rejects.toThrow('You are offline');
    expect((await db.messages.get(failedId))?.status).toBe('failed');
    expect(await service.retryPendingMessages('u1')).toBe(0);
    // Only the sender can retry.
    await expect(service.retryMessage(failedId, 'u2')).rejects.toThrow('only retry your own');

    setOnline(true);
    expect(await service.retryPendingMessages('u1')).toBe(1);
    const retried = await db.messages.get(failedId);
    expect(retried?.status).toBe('sending');
    expect(retried?.deliveredBy).toEqual([]);
    expect(retried?.readBy).toEqual([]);
    const chatAfter = await service.getChat('group-1');
    expect(chatAfter?.unreadCounts).toMatchObject({ u2: 1, u3: 1 });
    expect((await db.notifications.toArray()).filter((n) => n.userId === 'u2')).toHaveLength(1);
    await vi.waitFor(
      async () => {
        expect((await db.messages.get(failedId))?.status).toBe('sent');
      },
      { timeout: 2000, interval: 50 },
    );
  });

  it('retryMessage is a no-op for non-failed rows and validates failed attachments', async () => {
    await putMessage({ id: 'sent-1', chatId: 'group-1', senderId: 'u1', text: 'done', status: 'sent' });
    await service.retryMessage('sent-1', 'u1');
    expect((await db.messages.get('sent-1'))?.status).toBe('sent');
    await expect(service.retryMessage('missing', 'u1')).rejects.toThrow('not found');

    await putMessage({
      id: 'bad-failed',
      chatId: 'group-1',
      senderId: 'u1',
      text: 'x',
      status: 'failed',
      attachments: [{ ...IMAGE_ATTACHMENT, name: 'evil.exe' }],
    });
    await expect(service.retryMessage('bad-failed', 'u1')).rejects.toMatchObject({ code: 'dangerous' });
  });

  it('delivered/read receipts are backend-confirmed and drive honest status + unread counts', async () => {
    const outId = await service.sendMessage('group-1', newMessage('group-1', 'u1', 'hello'));
    await putMessage({
      id: 'in-1',
      chatId: 'group-1',
      senderId: 'u2',
      text: 'incoming',
      timestamp: new Date('2026-10-02T10:00:00.000Z').toISOString(),
    });
    await putMessage({
      id: 'in-2',
      chatId: 'group-1',
      senderId: 'u3',
      text: 'incoming two',
      timestamp: new Date('2026-10-02T10:01:00.000Z').toISOString(),
    });
    await putMessage({
      id: 'failed-other',
      chatId: 'group-1',
      senderId: 'u1',
      text: 'failed',
      status: 'failed',
    });
    await putMessage({
      id: 'deleted-other',
      chatId: 'group-1',
      senderId: 'u2',
      text: 'gone',
      deletedAt: new Date().toISOString(),
    });

    expect(await service.unreadCount('group-1', 'u1')).toBe(2);
    expect(await service.unreadCount('group-1', 'outsider')).toBe(0);

    // Viewing the list marks all incoming delivered; unread count remains until read.
    await service.markAllDelivered('u1');
    expect((await db.messages.get('in-1'))?.deliveredBy).toContain('u1');
    expect((await db.messages.get('in-2'))?.deliveredBy).toContain('u1');
    expect((await db.messages.get(outId))?.deliveredBy).toEqual([]);
    expect((await db.messages.get(outId))?.readBy).toEqual([]);
    expect(await service.unreadCount('group-1', 'u1')).toBe(2);

    // As recipient, deliveredBy for u1's outgoing message is only set when u2/u3 receive it.
    const outBefore = await db.messages.get(outId);
    expect(
      computeMessageStatus({
        status: 'sent',
        recipients: ['u2', 'u3'],
        deliveredBy: (outBefore?.deliveredBy as string[]) ?? [],
        readBy: (outBefore?.readBy as string[]) ?? [],
      }),
    ).toBe('sent');

    await service.markDelivered('group-1', 'u2');
    const partial = await db.messages.get(outId);
    expect(
      computeMessageStatus({
        status: 'sent',
        recipients: ['u2', 'u3'],
        deliveredBy: partial?.deliveredBy as string[],
        readBy: partial?.readBy as string[],
      }),
    ).toBe('sent');

    await service.markDelivered('group-1', 'u3');
    const delivered = await db.messages.get(outId);
    expect(
      computeMessageStatus({
        status: 'sent',
        recipients: ['u2', 'u3'],
        deliveredBy: delivered?.deliveredBy as string[],
        readBy: delivered?.readBy as string[],
      }),
    ).toBe('delivered');
    // Own messages never get self-delivery or self-read flags.
    expect(delivered?.deliveredBy).not.toContain('u1');
    expect(delivered?.readBy).not.toContain('u1');

    // Thread open marks incoming messages read + delivered and clears unread.
    await service.markThreadRead('group-1', 'u1');
    expect((await db.messages.get('in-1'))?.readBy).toContain('u1');
    expect((await db.messages.get('in-2'))?.readBy).toContain('u1');
    expect((await db.messages.get('failed-other'))?.readBy).toEqual([]);
    expect((await db.messages.get('deleted-other'))?.readBy).toEqual(['u1']);
    expect(await service.unreadCount('group-1', 'u1')).toBe(0);
    expect(await service.hasUnread('group-1', 'u1')).toBe(false);
    const refreshed = await service.getChat('group-1');
    expect((refreshed?.unreadCounts as Record<string, number> | undefined)?.u1).toBe(0);
    expect((refreshed?.lastReadAt as Record<string, string> | undefined)?.u1).toBeTruthy();

    // Once the group recipients read it, the sender's message is 'read'.
    await service.markThreadRead('group-1', 'u2');
    await service.markThreadRead('group-1', 'u3');
    const read = await db.messages.get(outId);
    expect(
      computeMessageStatus({
        status: 'sent',
        recipients: ['u2', 'u3'],
        deliveredBy: read?.deliveredBy as string[],
        readBy: read?.readBy as string[],
      }),
    ).toBe('read');
  });

  it('unreadCount ignores messages sent before lastReadAt even without readBy flags (legacy rows)', async () => {
    await putChat({
      id: 'legacy',
      members: ['u1', 'u2'],
      lastReadAt: { u1: new Date('2026-10-02T12:00:00.000Z').toISOString() },
      unreadCounts: { u1: 5 },
    });
    await putMessage({
      id: 'legacy-old',
      chatId: 'legacy',
      senderId: 'u2',
      text: 'old',
      timestamp: new Date('2026-10-02T11:00:00.000Z').toISOString(),
    });
    await putMessage({
      id: 'legacy-new',
      chatId: 'legacy',
      senderId: 'u2',
      text: 'new',
      timestamp: new Date('2026-10-02T13:00:00.000Z').toISOString(),
    });
    expect(await service.unreadCount('legacy', 'u1')).toBe(1);
  });
});

describe('chatService — edit, delete, forward, pin, mute/archive', () => {
  const service = new ChatService();

  it('editMessage only allows the owner and refreshes the chat preview', async () => {
    await putMessage({ id: 'm1', chatId: 'group-1', senderId: 'u1', text: 'original' });
    await expect(service.editMessage('m1', 'u2', 'hacked')).rejects.toThrow('only edit your own');
    await expect(service.editMessage('missing', 'u1', 'x')).rejects.toThrow('only edit your own');
    await expect(service.editMessage('m1', 'u1', '   ')).rejects.toThrow('Message cannot be empty.');
    await expect(
      service.editMessage('m1', 'u1', 'x'.repeat(MAX_MESSAGE_TEXT_LENGTH + 1)),
    ).rejects.toThrow('at most');

    await service.editMessage('m1', 'u1', '  updated text  ');
    const row = await db.messages.get('m1');
    expect(row?.text).toBe('updated text');
    expect(row?.editedAt).toBeTruthy();
    expect((await service.getChat('group-1'))?.lastMessage).toBe('updated text');

    await service.deleteMessage('m1', 'u1');
    await expect(service.editMessage('m1', 'u1', 'nope')).rejects.toThrow('has been deleted');
  });

  it('deleteMessage soft-deletes only owned messages and keeps history / preview honest', async () => {
    await putMessage({ id: 'm1', chatId: 'group-1', senderId: 'u1', text: 'mine', attachments: [IMAGE_ATTACHMENT] });
    await putMessage({
      id: 'm2',
      chatId: 'group-1',
      senderId: 'u2',
      text: 'theirs',
      timestamp: new Date('2026-10-02T10:00:00.000Z').toISOString(),
    });
    await expect(service.deleteMessage('m1', 'u2')).rejects.toThrow('only delete your own');

    await service.deleteMessage('m1', 'u1');
    const row = await db.messages.get('m1');
    expect(row?.deletedAt).toBeTruthy();
    expect(row?.text).toBe('');
    expect(row?.attachments).toEqual([]);
    expect(row?.pinned).toBe(false);
    // The soft-deleted row still exists so other members see the deleted notice.
    expect(await db.messages.get('m1')).toBeDefined();
    expect(service.previewText(Message.fromMap('m1', row!))).toBe('Message deleted');
    expect((await service.getChat('group-1'))?.lastMessage).toBe('theirs');
  });

  it('previewText covers deleted, text and attachment-only messages', () => {
    expect(service.previewText({ text: '  hi  ', attachments: [] })).toBe('hi');
    expect(service.previewText({ text: '', attachments: [IMAGE_ATTACHMENT] })).toBe('Photo');
    expect(
      service.previewText({
        text: '',
        attachments: [{ ...IMAGE_ATTACHMENT, kind: 'video', name: 'clip.mp4', mime: 'video/mp4' }],
      }),
    ).toBe('Video');
    expect(service.previewText({ text: '', attachments: [DOC_ATTACHMENT] })).toBe('brief.pdf');
    expect(service.previewText({ text: '', attachments: [] })).toBe('');
    expect(service.previewText({ text: 'x', attachments: [], deletedAt: new Date() })).toBe(
      'Message deleted',
    );
  });

  it('forwardMessage authorizes source + targets, copies attachments and records forwarded name', async () => {
    await putMessage({
      id: 'src',
      chatId: 'group-1',
      senderId: 'u2',
      text: 'share this',
      attachments: [IMAGE_ATTACHMENT],
    });
    await expect(service.forwardMessage('src', 'outsider', ['group-2'])).rejects.toThrow(
      CHAT_ACCESS_ERROR,
    );
    await expect(service.forwardMessage('missing', 'u1', ['group-2'])).rejects.toThrow('not found');
    await expect(service.forwardMessage('src', 'u1', [])).rejects.toThrow('Choose a conversation');
    await expect(service.forwardMessage('src', 'u1', ['group-hidden'])).rejects.toThrow(CHAT_ACCESS_ERROR);

    const created = await service.forwardMessage('src', 'u1', ['group-2', 'group-2']);
    expect(created).toHaveLength(1);
    const forwarded = await db.messages.get(created[0]);
    expect(forwarded?.chatId).toBe('group-2');
    expect(forwarded?.senderId).toBe('u1');
    expect(forwarded?.text).toBe('share this');
    expect(forwarded?.forwardedFromName).toBe('Kofi Boateng');
    const atts = forwarded?.attachments as MessageAttachment[];
    expect(atts).toHaveLength(1);
    expect(atts[0].id).not.toBe(IMAGE_ATTACHMENT.id);
    expect(atts[0].url).toBe(IMAGE_ATTACHMENT.url);
    expect((await service.getChat('group-2'))?.unreadCounts).toMatchObject({ u3: 1 });

    await service.deleteMessage('src', 'u2');
    await expect(service.forwardMessage('src', 'u1', ['group-2'])).rejects.toThrow(
      'Deleted messages cannot be forwarded.',
    );
  });

  it('togglePin requires membership when an actor is provided', async () => {
    await putMessage({ id: 'm1', chatId: 'group-1', senderId: 'u1', text: 'pin me' });
    await expect(service.togglePin('m1', 'outsider')).rejects.toThrow(CHAT_ACCESS_ERROR);
    await expect(service.togglePin('missing', 'u1')).rejects.toThrow('not found');
    expect(await service.togglePin('m1', 'u2')).toBe(true);
    expect((await db.messages.get('m1'))?.pinned).toBe(true);
    expect(await service.togglePin('m1')).toBe(false);
    expect((await db.messages.get('m1'))?.pinned).toBe(false);
  });

  it('mute and archive are per-user and preserve history for everyone', async () => {
    await putMessage({ id: 'm1', chatId: 'group-1', senderId: 'u2', text: 'keep me' });
    expect(await service.isMuted('group-1', 'u1')).toBe(false);
    await service.toggleMute('group-1', 'u1');
    expect(await service.isMuted('group-1', 'u1')).toBe(true);
    expect(await service.isMuted('group-1', 'u2')).toBe(false);
    expect((await service.getChat('group-1'))?.mutedBy).toEqual(['u1']);
    await service.toggleMute('group-1', 'u1');
    expect(await service.isMuted('group-1', 'u1')).toBe(false);

    // Legacy row-level mute flag still applies when no per-user mutedBy exists.
    await putChat({ id: 'legacy-muted', members: ['u1', 'u2'], isMuted: true });
    expect(await service.isMuted('legacy-muted', 'u1')).toBe(true);
    expect(await service.isMuted('missing', 'u1')).toBe(false);

    expect(await service.isArchived('group-1', 'u1')).toBe(false);
    await service.setArchived('group-1', 'u1', true);
    expect(await service.isArchived('group-1', 'u1')).toBe(true);
    expect(await service.isArchived('group-1', 'u2')).toBe(false);
    // Idempotent archive does not duplicate the uid.
    await service.setArchived('group-1', 'u1', true);
    expect((await service.getChat('group-1'))?.archivedBy).toEqual(['u1']);
    await service.setArchived('group-1', 'u1', false);
    expect(await service.isArchived('group-1', 'u1')).toBe(false);
    // Messages are intact after archive/hide operations.
    expect((await db.messages.get('m1'))?.text).toBe('keep me');
    // Sending a message un-archives the conversation for its sender.
    await service.setArchived('group-1', 'u1', true);
    await service.sendMessage('group-1', newMessage('group-1', 'u1', 'bump'));
    expect(await service.isArchived('group-1', 'u1')).toBe(false);
  });
});

describe('chatService — private attachment authorization', () => {
  const service = new ChatService();

  it('authorizes attachments only for chat members and non-deleted messages', async () => {
    await putMessage({
      id: 'm1',
      chatId: 'group-1',
      senderId: 'u2',
      text: 'files',
      attachments: [IMAGE_ATTACHMENT, DOC_ATTACHMENT],
    });
    const ok = await service.authorizeAttachment('m1', 'att-doc', 'u1');
    expect(ok).toEqual(DOC_ATTACHMENT);
    await expect(service.authorizeAttachment('m1', 'att-doc', 'outsider')).rejects.toThrow(
      CHAT_ATTACHMENT_ACCESS_ERROR,
    );
    await expect(service.authorizeAttachment('m1', 'att-doc', '')).rejects.toThrow(
      CHAT_ATTACHMENT_ACCESS_ERROR,
    );
    await expect(service.authorizeAttachment('m1', 'wrong-id', 'u1')).rejects.toThrow('not found');
    await expect(service.authorizeAttachment('missing', 'att-doc', 'u1')).rejects.toThrow('not found');

    // Tampered stored attachment metadata is rejected at authorization time.
    const row = await db.messages.get('m1');
    await db.messages.put({
      ...row,
      attachments: [{ ...IMAGE_ATTACHMENT, url: 'javascript:alert(1)' }],
    });
    await expect(service.authorizeAttachment('m1', 'att-img', 'u1')).rejects.toMatchObject({
      code: 'unsafe-url',
    });
    await db.messages.put({ ...row, attachments: [{ ...IMAGE_ATTACHMENT, name: 'evil.exe' }] });
    await expect(service.authorizeAttachment('m1', 'att-img', 'u1')).rejects.toMatchObject({
      code: 'dangerous',
    });

    // Deleted messages no longer release attachments even to members.
    await db.messages.put({ ...row, attachments: [IMAGE_ATTACHMENT, DOC_ATTACHMENT] });
    await service.deleteMessage('m1', 'u2');
    await expect(service.authorizeAttachment('m1', 'att-doc', 'u1')).rejects.toThrow(
      'no longer available',
    );
  });

  it('keeps failed-message attachments private to the sender', async () => {
    await putMessage({
      id: 'offline-m',
      chatId: 'group-1',
      senderId: 'u1',
      text: 'offline',
      status: 'failed',
      attachments: [IMAGE_ATTACHMENT],
    });
    expect((await service.authorizeAttachment('offline-m', 'att-img', 'u1')).name).toBe('photo.png');
    await expect(service.authorizeAttachment('offline-m', 'att-img', 'u2')).rejects.toThrow(
      CHAT_ATTACHMENT_ACCESS_ERROR,
    );
  });
});

describe('chatService — user search & presence', () => {
  const service = new ChatService();

  it('searchUsers filters self, blocked, suspended and permission-restricted accounts', async () => {
    await putUser({ uid: 'blocked-by-me', name: 'Blocked Person' });
    await putUser({ uid: 'blocked-me', name: 'Blocker' });
    await putUser({ uid: 'suspended', name: 'Suspended Person' });
    await putUser({ uid: 'stranger', name: 'Esi Stranger' });
    await db.users.put({ ...(await db.users.get('blocked-by-me')!), username: 'blockedone' });
    await db.users.put({ ...(await db.users.get('u1')!), blockedUids: ['blocked-by-me'] });
    await db.users.put({ ...(await db.users.get('blocked-me')!), blockedUids: ['u1'] });
    await db.users.put({ ...(await db.users.get('suspended')!), suspended: true });
    await db.users.put({ ...(await db.users.get('stranger')!), messagePermission: 'followers' });
    await db.users.put({
      ...(await db.users.get('u3')!),
      username: 'esi.owusu',
      bio: 'Event lover',
      avatarUrl: '/seed/a.png',
    });

    expect(await service.searchUsers('', 'u1')).toEqual([]);
    expect(await service.searchUsers('esi', '')).toEqual([]);

    const results = await service.searchUsers('Esi', 'u1');
    expect(results.map((r) => r.uid)).toEqual(['u3']);
    expect(results[0]).toMatchObject({
      name: 'Esi Owusu',
      username: 'esi.owusu',
      bio: 'Event lover',
      avatarUrl: '/seed/a.png',
      isFollowing: false,
    });

    // Followers-only account appears once following.
    expect((await service.searchUsers('Stranger', 'u1')).map((r) => r.uid)).toEqual([]);
    await db.follows.put({
      id: 'u1_stranger',
      followerId: 'u1',
      followingId: 'stranger',
      createdAt: new Date().toISOString(),
    });
    const afterFollow = await service.searchUsers('stranger', 'u1');
    expect(afterFollow.map((r) => r.uid)).toEqual(['stranger']);
    expect(afterFollow[0].isFollowing).toBe(true);

    // Blocked / suspended never appear; self is excluded; limit applies.
    const all = await service.searchUsers('e', 'u1');
    expect(all.map((r) => r.uid)).not.toContain('u1');
    expect(all.map((r) => r.uid)).not.toContain('blocked-by-me');
    expect(all.map((r) => r.uid)).not.toContain('blocked-me');
    expect(all.map((r) => r.uid)).not.toContain('suspended');
    const limited = await service.searchUsers('u', 'u1', 1);
    expect(limited.length).toBeLessThanOrEqual(1);

    // Username match and display-name fallback for blank names.
    await putUser({ uid: 'noname' });
    await db.users.put({ ...(await db.users.get('noname')!), name: '', username: 'mysteryhandle' });
    const byUsername = await service.searchUsers('mystery', 'u1');
    expect(byUsername[0]).toMatchObject({ uid: 'noname', name: 'EventHub user' });
  });

  it('heartbeat presence is fresh only within the stale window, with demo fallback', async () => {
    const now = new Date('2026-12-18T12:00:00.000Z');
    await service.touchPresence('u1');
    await service.touchPresence('u2');
    await service.touchPresence('att-1');

    const fresh = await service.presenceFor(['u1', 'u2', 'u3', 'att-1', 'att-4', ''], new Date());
    expect(fresh.u1).toBe(true);
    expect(fresh.u2).toBe(true);
    expect(fresh.u3).toBe(false);
    expect(fresh['att-1']).toBe(true);
    expect(fresh['att-4']).toBe(deterministicDemoPresence('att-4'));
    expect(Object.keys(fresh)).not.toContain('');

    // Stale session rows fall back to the deterministic demo rule for seeded ids.
    const later = new Date(Date.now() + PRESENCE_STALE_MS + 5000);
    const stale = await service.presenceFor(['u1', 'att-1'], later);
    expect(stale.u1).toBe(false);
    expect(stale['att-1']).toBe(deterministicDemoPresence('att-1'));

    // Clearing presence removes the heartbeat row.
    await service.clearPresence('u1');
    expect(await db.session.get('presence:u1')).toBeUndefined();
    expect((await service.presenceFor(['u1'])).u1).toBe(false);
    await service.touchPresence('');
    expect(await db.session.get('presence:')).toBeUndefined();

    // Fake timestamps within window are respected.
    await db.session.put({
      key: 'presence:u3',
      value: { uid: 'u3', lastSeen: new Date(now.getTime() - 10_000).toISOString() },
    });
    expect((await service.presenceFor(['u3'], now)).u3).toBe(true);
    expect(
      (await service.presenceFor(['u3'], new Date(now.getTime() + PRESENCE_STALE_MS))).u3,
    ).toBe(false);
  });

  it('exposes convenience lookups used by the UI', async () => {
    await db.users.put({ ...(await db.users.get('u2')!), avatarUrl: '/seed/u2.png' });
    await db.events.put({ id: 'evt-9', title: 'Highlife Night', coverImageUrl: '/seed/images/x.webp' });
    await putChat({ id: 'event-chat', members: ['u1', 'u2'], eventId: 'evt-9', organizerId: 'u2' });
    expect(await service.userName('u2')).toBe('Kofi Boateng');
    expect(await service.userName('missing')).toBe('Unknown');
    expect(await service.userAvatarUrl('u2')).toBe('/seed/u2.png');
    expect(await service.userAvatarUrl('missing')).toBe('');
    expect(await service.eventTitleForChat('event-chat')).toBe('Highlife Night');
    expect(await service.eventCoverForChat('event-chat')).toBe('/seed/images/x.webp');
    expect(await service.eventTitleForChat('group-1')).toBeNull();
    expect(await service.eventCoverForChat('group-1')).toBe('');
    expect(await service.eventTitleForChat('missing')).toBeNull();
    await db.follows.put({
      id: 'u1_u2',
      followerId: 'u1',
      followingId: 'u2',
      createdAt: new Date().toISOString(),
    });
    expect(await service.followingIds('u1', 'u2')).toBe(true);
    expect(await service.followingIds('u2', 'u1')).toBe(false);
    expect(await service.prepareAttachment(new File(['hi'], 'note.txt', { type: 'text/plain' }))).toMatchObject({
      name: 'note.txt',
      kind: 'document',
    });
  });
});

describe('chatDelivery & chatDrafts helpers', () => {
  it('computeMessageStatus only reports delivered/read when every recipient confirms', () => {
    expect(
      computeMessageStatus({ status: 'failed', recipients: ['u2'], deliveredBy: ['u2'], readBy: ['u2'] }),
    ).toBe('failed');
    expect(
      computeMessageStatus({ status: 'sending', recipients: ['u2'], deliveredBy: [], readBy: [] }),
    ).toBe('sending');
    expect(
      computeMessageStatus({ status: 'sent', recipients: [], deliveredBy: [], readBy: [] }),
    ).toBe('sent');
    expect(
      computeMessageStatus({ status: 'sent', recipients: ['u2', 'u3'], deliveredBy: ['u2'], readBy: [] }),
    ).toBe('sent');
    expect(
      computeMessageStatus({
        status: 'sent',
        recipients: ['u2', 'u3'],
        deliveredBy: ['u2', 'u3'],
        readBy: [],
      }),
    ).toBe('delivered');
    expect(
      computeMessageStatus({
        status: 'sent',
        recipients: ['u2', 'u3'],
        deliveredBy: ['u2', 'u3'],
        readBy: ['u2'],
      }),
    ).toBe('delivered');
    expect(
      computeMessageStatus({
        status: 'sent',
        recipients: ['u2', 'u3'],
        deliveredBy: ['u2', 'u3'],
        readBy: ['u2', 'u3'],
      }),
    ).toBe('read');
    expect(statusLabelFor('sending')).toBe('Sending');
    expect(statusLabelFor('sent')).toBe('Sent');
    expect(statusLabelFor('delivered')).toBe('Delivered');
    expect(statusLabelFor('read')).toBe('Read');
    expect(statusLabelFor('failed')).toBe('Failed to send');
  });

  it('replyPreviewFor handles deleted, text, long text and attachments', () => {
    expect(replyPreviewFor({ text: 'hi', attachments: [], deletedAt: new Date() })).toBe('Deleted message');
    expect(replyPreviewFor({ text: '  hello  ', attachments: [] })).toBe('hello');
    const long = 'x'.repeat(200);
    const preview = replyPreviewFor({ text: long, attachments: [] });
    expect(preview).toHaveLength(141);
    expect(preview.endsWith('…')).toBe(true);
    expect(replyPreviewFor({ text: '', attachments: [IMAGE_ATTACHMENT] })).toBe('Photo');
    expect(
      replyPreviewFor({
        text: '',
        attachments: [{ ...IMAGE_ATTACHMENT, kind: 'video', mime: 'video/mp4', name: 'clip.mp4' }],
      }),
    ).toBe('Video');
    expect(replyPreviewFor({ text: '', attachments: [DOC_ATTACHMENT] })).toBe('brief.pdf');
    expect(replyPreviewFor({ text: '', attachments: [] })).toBe('Message');
  });

  it('drafts persist per conversation and clear cleanly', () => {
    expect(draftKey('c1')).toBe(`${CHAT_DRAFT_PREFIX}c1`);
    expect(loadChatDraft('c1')).toBe('');
    saveChatDraft('c1', 'hello draft\nsecond line');
    saveChatDraft('c2', 'other draft');
    expect(loadChatDraft('c1')).toBe('hello draft\nsecond line');
    expect(loadChatDraft('c2')).toBe('other draft');
    expect(window.localStorage.getItem(draftKey('c1'))).toBe('hello draft\nsecond line');
    clearChatDraft('c1');
    expect(loadChatDraft('c1')).toBe('');
    expect(window.localStorage.getItem(draftKey('c1'))).toBeNull();
    expect(loadChatDraft('c2')).toBe('other draft');
    // Empty ids are ignored safely.
    saveChatDraft('', 'x');
    expect(loadChatDraft('')).toBe('');
  });
});
