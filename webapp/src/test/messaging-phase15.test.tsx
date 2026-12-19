import { act, configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { db, setSessionUid } from '../db/db';
import { MessageAttachment, UserStatus } from '../models';
import { STATUS_TTL_MS } from '../lib/constants';
import { draftKey } from '../lib/chatDrafts';
import { putUser } from './helpers';
import { resetDatabase } from './setup';

// Lazy route chunks + live queries can take >1s under full-suite CPU load.
configure({ asyncUtilTimeout: 8000 });

const CSV_URL = `data:text/csv;base64,${btoa('slot,time\n1,8:00 PM')}`;

interface ChatSeed {
  id: string;
  type?: 'direct' | 'group';
  members: string[];
  organizerId?: string;
  eventId?: string;
  readOnly?: boolean;
  archivedBy?: string[];
  mutedBy?: string[];
  createdAt?: string;
}

async function putChat(seed: ChatSeed): Promise<string> {
  const organizerId = seed.organizerId ?? seed.members[0] ?? '';
  await db.chats.put({
    id: seed.id,
    type: seed.type ?? 'group',
    eventId: seed.eventId ?? '',
    organizerId,
    attendeeIds: seed.members.filter((member) => member !== organizerId),
    memberIds: seed.members,
    createdBy: organizerId,
    lastMessage: '',
    lastMessageAt: seed.createdAt ?? '2026-01-01T10:00:00.000Z',
    createdAt: seed.createdAt ?? '2026-01-01T10:00:00.000Z',
    unreadCounts: {},
    readOnly: seed.readOnly === true,
    lastReadAt: {},
    mutedBy: seed.mutedBy ?? [],
    archivedBy: seed.archivedBy ?? [],
    hiddenBy: [],
    isMuted: false,
  });
  return seed.id;
}

interface MessageSeed {
  id: string;
  chatId: string;
  senderId: string;
  text?: string;
  timestamp?: Date;
  status?: string;
  attachments?: MessageAttachment[];
  deliveredBy?: string[];
  readBy?: string[];
  editedAt?: string | null;
  deletedAt?: string | null;
  pinned?: boolean;
  replyToMessageId?: string | null;
  replyToPreview?: string;
  forwardedFromName?: string;
}

function messageRow(seed: MessageSeed): Record<string, unknown> {
  return {
    id: seed.id,
    chatId: seed.chatId,
    senderId: seed.senderId,
    text: seed.text ?? '',
    timestamp: (seed.timestamp ?? new Date()).toISOString(),
    status: seed.status ?? 'sent',
    attachments: seed.attachments ?? [],
    deliveredBy: seed.deliveredBy ?? [],
    readBy: seed.readBy ?? [],
    editedAt: seed.editedAt ?? null,
    deletedAt: seed.deletedAt ?? null,
    pinned: seed.pinned ?? false,
    replyToMessageId: seed.replyToMessageId ?? null,
    ...(seed.replyToPreview ? { replyToPreview: seed.replyToPreview } : {}),
    ...(seed.forwardedFromName ? { forwardedFromName: seed.forwardedFromName } : {}),
  };
}

async function putMessage(seed: MessageSeed): Promise<string> {
  await db.messages.put(messageRow(seed));
  return seed.id;
}

async function putStatus(seed: {
  id: string;
  authorId: string;
  text: string;
  visibility?: 'public' | 'followers' | 'contacts';
  createdAt: Date;
  expiresAt?: Date;
  viewedBy?: string[];
}): Promise<string> {
  const status = new UserStatus({
    id: seed.id,
    authorId: seed.authorId,
    text: seed.text,
    visibility: seed.visibility ?? 'public',
    createdAt: seed.createdAt,
    expiresAt: seed.expiresAt ?? new Date(seed.createdAt.getTime() + STATUS_TTL_MS),
    viewedBy: seed.viewedBy ?? [],
  });
  await db.statuses.put({ ...status.toMap(), id: seed.id });
  return seed.id;
}

async function baseFixture(): Promise<void> {
  await putUser({ uid: 'u1', name: 'Ama Mensah' });
  await putUser({ uid: 'u2', name: 'Kofi Boateng' });
  await putUser({ uid: 'u3', name: 'Esi Owusu' });
  await putUser({ uid: 'outsider', name: 'Outside User' });
  await db.users.put({ ...(await db.users.get('u2')!), username: 'kofi', avatarUrl: '' });
  await db.users.put({ ...(await db.users.get('u3')!), username: 'esi', avatarUrl: '' });
  await db.events.put({
    id: 'evt-1',
    title: 'Highlife Night',
    coverImageUrl: '/seed/images/social-party-group.webp',
    ownerId: 'u2',
    status: 'published',
    startDate: new Date(Date.now() + 86_400_000).toISOString(),
  });
  await putChat({
    id: 'c-direct',
    type: 'direct',
    members: ['u1', 'u2'],
    organizerId: 'u1',
    createdAt: '2026-01-01T10:00:00.000Z',
  });
  await putChat({
    id: 'c-group',
    type: 'group',
    members: ['u1', 'u2', 'u3'],
    organizerId: 'u2',
    eventId: 'evt-1',
    createdAt: '2026-01-01T10:00:00.000Z',
  });
  await putChat({
    id: 'c-other',
    type: 'direct',
    members: ['u1', 'u3'],
    organizerId: 'u1',
    createdAt: '2026-01-02T10:00:00.000Z',
  });
}

function renderAt(route: string): ReturnType<typeof render> {
  window.history.pushState({}, '', route);
  return render(<App />);
}

async function closeTopDialog(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.keyboard('{Escape}');
}

beforeEach(async () => {
  await resetDatabase();
  await baseFixture();
  window.localStorage.clear();
  window.innerWidth = 1024;
  Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
  await setSessionUid('u1');
});

afterEach(() => {
  vi.restoreAllMocks();
  window.innerWidth = 1024;
  Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
  window.localStorage.clear();
});

describe('messaging workspace — conversation list, statuses & layout', () => {
  it('shows EventHub branding, sorted conversations, unread badge, presence and status viewer', async () => {
    const user = userEvent.setup({ delay: null });
    const now = Date.now();
    await putMessage({
      id: 'm-direct',
      chatId: 'c-direct',
      senderId: 'u2',
      text: 'See you at the rooftop',
      timestamp: new Date(now - 5_000),
    });
    await putMessage({
      id: 'm-group',
      chatId: 'c-group',
      senderId: 'u2',
      text: 'Event hello',
      timestamp: new Date(now - 120_000),
      readBy: ['u1'],
    });
    await db.session.put({
      key: 'presence:u2',
      value: { uid: 'u2', lastSeen: new Date().toISOString() },
    });
    await putStatus({
      id: 's-u2',
      authorId: 'u2',
      text: 'Poolside soon',
      createdAt: new Date(now - 60_000),
    });
    await putStatus({
      id: 's-u3-expired',
      authorId: 'u3',
      text: 'Gone already',
      createdAt: new Date(now - STATUS_TTL_MS - 5_000),
      expiresAt: new Date(now - 1_000),
    });

    renderAt('/chats');

    expect(await screen.findByText('Messages')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'EventHub home' })).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Conversations' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    // Latest activity sorts first: direct thread (5s ago) ahead of group (2m ago).
    expect(within(items[0]).getByText('Kofi Boateng')).toBeInTheDocument();
    expect(within(items[0]).getByText('See you at the rooftop')).toBeInTheDocument();
    expect(within(items[0]).getByLabelText('1 unread message')).toBeInTheDocument();
    expect(within(items[0]).getByLabelText('Online')).toBeInTheDocument();
    expect(within(items[1]).getByText('Highlife Night')).toBeInTheDocument();
    expect(within(items[1]).getByText('Kofi Boateng: Event hello')).toBeInTheDocument();

    // Status strip above the list: Add status + other authors, expired hidden.
    const strip = await screen.findByRole('region', { name: 'Statuses' });
    expect(within(strip).getByRole('button', { name: 'Add status' })).toBeInTheDocument();
    const viewStatus = await within(strip).findByRole('button', {
      name: "View Kofi Boateng's status",
    });
    expect(
      within(strip).queryByRole('button', { name: "View Esi Owusu's status" }),
    ).not.toBeInTheDocument();

    await user.click(viewStatus);
    const viewer = await screen.findByRole('dialog', {
      name: 'Status from Kofi Boateng',
    });
    expect(within(viewer).getByText('Poolside soon')).toBeInTheDocument();
    expect(within(viewer).getAllByText(/Expires in/).length).toBeGreaterThan(0);
    await waitFor(async () => {
      const status = await db.statuses.get('s-u2');
      expect((status?.viewedBy as string[]) ?? []).toContain('u1');
    });
    await user.click(within(viewer).getByRole('button', { name: 'Close status viewer' }));

    // Search narrows the conversation list.
    const search = screen.getByLabelText('Search conversations');
    await user.type(search, 'Highlife');
    expect(within(list).getByText('Highlife Night')).toBeInTheDocument();
    expect(within(list).queryByText('Kofi Boateng')).not.toBeInTheDocument();
    await user.clear(search);
    expect(within(list).getByText('Kofi Boateng')).toBeInTheDocument();
  }, 30_000);
});

describe('messaging workspace — temporary statuses', () => {
  it('publishes, views and deletes an own status with expiry and visibility', async () => {
    const user = userEvent.setup({ delay: null });
    renderAt('/chats');

    const addButton = await screen.findByRole('button', { name: 'Add status' });
    await user.click(addButton);
    const composer = await screen.findByRole('dialog', { name: 'Add status' });
    await user.type(
      within(composer).getByLabelText("What's happening?"),
      'Sunset session tonight',
    );
    await user.selectOptions(within(composer).getByLabelText('Who can see this?'), 'followers');
    await user.click(within(composer).getByRole('button', { name: 'Post status' }));

    expect(
      await screen.findByText('Status published · visible for 24 hours'),
    ).toBeInTheDocument();
    await waitFor(async () => {
      const rows = await db.statuses.toArray();
      expect(rows).toHaveLength(1);
      expect(rows[0].text).toBe('Sunset session tonight');
      expect(rows[0].visibility).toBe('followers');
      const createdAt = new Date(String(rows[0].createdAt)).getTime();
      const expiresAt = new Date(String(rows[0].expiresAt)).getTime();
      expect(expiresAt - createdAt).toBe(STATUS_TTL_MS);
    });

    const strip = screen.getByRole('region', { name: 'Statuses' });
    expect(await within(strip).findByText('Your status')).toBeInTheDocument();
    await user.click(await within(strip).findByRole('button', { name: 'View your status' }));

    const viewer = await screen.findByRole('dialog', { name: 'Status from Ama Mensah' });
    expect(within(viewer).getByText('Sunset session tonight')).toBeInTheDocument();
    expect(within(viewer).getByText(/Followers/)).toBeInTheDocument();
    expect(within(viewer).getAllByText(/Expires in/).length).toBeGreaterThan(0);

    await user.click(within(viewer).getByRole('button', { name: 'Delete status' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete status?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Status deleted.')).toBeInTheDocument();
    await waitFor(async () => {
      expect(await db.statuses.count()).toBe(0);
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Status from/ })).not.toBeInTheDocument();
    });
    expect(await within(strip).findByText('Add status')).toBeInTheDocument();
  }, 30_000);
});

describe('messaging workspace — thread rendering, receipts & realtime', () => {
  it('renders short, long, multiline and failed bubbles with honest receipts and updates live', async () => {
    const user = userEvent.setup({ delay: null });
    const base = Date.now() - 600_000;
    const longText = 'LongUnbrokenWord'.repeat(40);
    await putMessage({
      id: 'm-short',
      chatId: 'c-direct',
      senderId: 'u2',
      text: 'Short hi',
      timestamp: new Date(base),
    });
    await putMessage({
      id: 'm-long',
      chatId: 'c-direct',
      senderId: 'u2',
      text: longText,
      timestamp: new Date(base + 1_000),
    });
    await putMessage({
      id: 'm-multi',
      chatId: 'c-direct',
      senderId: 'u2',
      text: 'Line one\nLine two\n\nParagraph two',
      timestamp: new Date(base + 2_000),
    });
    await putMessage({
      id: 'm-sent',
      chatId: 'c-direct',
      senderId: 'u1',
      text: 'Just sent',
      status: 'sent',
      timestamp: new Date(base + 3_000),
    });
    await putMessage({
      id: 'm-delivered',
      chatId: 'c-direct',
      senderId: 'u1',
      text: 'Delivered one',
      status: 'sent',
      deliveredBy: ['u2'],
      timestamp: new Date(base + 4_000),
    });
    await putMessage({
      id: 'm-read',
      chatId: 'c-direct',
      senderId: 'u1',
      text: 'Read one',
      status: 'sent',
      deliveredBy: ['u2'],
      readBy: ['u2'],
      timestamp: new Date(base + 5_000),
    });
    await putMessage({
      id: 'm-failed',
      chatId: 'c-direct',
      senderId: 'u1',
      text: 'Failed one',
      status: 'failed',
      timestamp: new Date(base + 6_000),
    });

    renderAt('/chats/c-direct');

    expect(await screen.findByText('Short hi')).toBeInTheDocument();
    const row = (id: string) =>
      document.querySelector(`[data-message-id="${id}"]`) as HTMLElement;

    // Every bubble uses the compact, wrapping message classes.
    for (const id of ['m-short', 'm-long', 'm-multi', 'm-read']) {
      expect(row(id).querySelector('.eh-msg-bubble')).not.toBeNull();
      expect(row(id).querySelector('.eh-msg-text')).not.toBeNull();
    }
    expect(within(row('m-multi')).getByText(/Line one/).textContent).toBe(
      'Line one\nLine two\n\nParagraph two',
    );
    expect(within(row('m-long')).getByText(longText)).toBeInTheDocument();

    // Receipt labels are only promoted when backend receipts confirm them.
    expect(row('m-sent').dataset.messageStatus).toBe('sent');
    expect(row('m-sent').querySelector('[data-status-label]')?.textContent).toBe('Sent');
    expect(row('m-delivered').dataset.messageStatus).toBe('delivered');
    expect(row('m-delivered').querySelector('[data-status-label]')?.textContent).toBe(
      'Delivered',
    );
    expect(row('m-read').dataset.messageStatus).toBe('read');
    expect(row('m-read').querySelector('[data-status-label]')?.textContent).toBe('Read');
    expect(row('m-failed').dataset.messageStatus).toBe('failed');
    expect(within(row('m-failed')).getByRole('button', { name: 'Retry' })).toBeInTheDocument();

    // Opening the thread marks the incoming messages read for the viewer.
    await waitFor(async () => {
      const incoming = await db.messages.get('m-short');
      expect((incoming?.readBy as string[]) ?? []).toContain('u1');
    });

    // Real-time arrival: a message inserted into the store renders immediately.
    await act(async () => {
      await db.messages.put(
        messageRow({
          id: 'm-live',
          chatId: 'c-direct',
          senderId: 'u2',
          text: 'Realtime ping',
          timestamp: new Date(),
        }),
      );
    });
    await waitFor(() => {
      expect(row('m-live')).not.toBeNull();
    });
    expect(within(row('m-live')).getByText('Realtime ping')).toBeInTheDocument();
    await waitFor(async () => {
      const live = await db.messages.get('m-live');
      expect((live?.readBy as string[]) ?? []).toContain('u1');
    });

    // Unauthorized actions are hidden: own message offers edit/delete, other's offers report.
    await user.click(
      within(row('m-sent')).getByRole('button', { name: 'Message actions' }),
    );
    let menu = await screen.findByRole('dialog', { name: 'Message actions' });
    expect(within(menu).getByRole('button', { name: 'Edit message' })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: 'Delete message' })).toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Report message' })).not.toBeInTheDocument();
    await closeTopDialog(user);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Message actions' })).not.toBeInTheDocument();
    });

    await user.click(
      within(row('m-short')).getByRole('button', { name: 'Message actions' }),
    );
    menu = await screen.findByRole('dialog', { name: 'Message actions' });
    expect(within(menu).getByRole('button', { name: 'Report message' })).toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Edit message' })).not.toBeInTheDocument();
    expect(within(menu).queryByRole('button', { name: 'Delete message' })).not.toBeInTheDocument();
  }, 30_000);
});

describe('messaging workspace — composer, drafts & message actions', () => {
  it('supports Enter to send, Shift+Enter newlines and per-chat drafts across switches and reloads', async () => {
    const user = userEvent.setup({ delay: null });
    const app = renderAt('/chats/c-direct');

    let textarea = (await screen.findByLabelText('Message')) as HTMLTextAreaElement;
    const sendButton = screen.getByRole('button', { name: 'Send message' });
    expect(sendButton).toBeVisible();
    expect(sendButton).toBeDisabled();

    await user.type(textarea, 'Line one{Shift>}{Enter}{/Shift}Line two');
    expect(textarea.value).toBe('Line one\nLine two');
    expect(window.localStorage.getItem(draftKey('c-direct'))).toBe('Line one\nLine two');
    expect(await db.messages.count()).toBe(0);

    // Switching conversations keeps each draft isolated.
    let list = await screen.findByRole('list', { name: 'Conversations' });
    await user.click(within(list).getByText('Esi Owusu').closest('button')!);
    await waitFor(() => expect(window.location.pathname).toBe('/chats/c-other'));
    await waitFor(() => expect(screen.getByLabelText('Message')).toHaveValue(''));
    textarea = screen.getByLabelText('Message') as HTMLTextAreaElement;
    await user.type(textarea, 'Draft for Esi');

    list = await screen.findByRole('list', { name: 'Conversations' });
    await user.click(within(list).getByText('Kofi Boateng').closest('button')!);
    await waitFor(() => expect(window.location.pathname).toBe('/chats/c-direct'));
    await waitFor(() => expect(screen.getByLabelText('Message')).toHaveValue('Line one\nLine two'));

    // Unmount/remount restores the persisted draft from localStorage.
    app.unmount();
    renderAt('/chats/c-direct');
    await waitFor(() => expect(screen.getByLabelText('Message')).toHaveValue('Line one\nLine two'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled(),
    );

    textarea = screen.getByLabelText('Message') as HTMLTextAreaElement;
    textarea.focus();
    await user.type(textarea, '{Enter}');
    await waitFor(async () => {
      const rows = await db.messages.toArray();
      expect(rows.some((row) => row.text === 'Line one\nLine two' && row.status === 'sent')).toBe(
        true,
      );
    });
    await waitFor(() => {
      expect(document.querySelector('.eh-msg-text')?.textContent).toContain('Line one\nLine two');
    });
    expect(window.localStorage.getItem(draftKey('c-direct'))).toBeNull();

    // The visible Send button also sends.
    textarea = screen.getByLabelText('Message') as HTMLTextAreaElement;
    await user.type(textarea, 'Sent by button');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(async () => {
      const rows = await db.messages.toArray();
      expect(rows.some((row) => row.text === 'Sent by button' && row.status === 'sent')).toBe(true);
    });
  }, 30_000);

  it('edits, deletes, replies, copies, forwards and shows details for messages', async () => {
    const user = userEvent.setup({ delay: null });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    await putMessage({
      id: 'm-other',
      chatId: 'c-direct',
      senderId: 'u2',
      text: 'Original from Kofi',
      timestamp: new Date(Date.now() - 60_000),
    });
    await putMessage({
      id: 'm-mine',
      chatId: 'c-direct',
      senderId: 'u1',
      text: 'Mine to edit',
      timestamp: new Date(Date.now() - 30_000),
    });

    renderAt('/chats/c-direct');
    expect(await screen.findByText('Mine to edit')).toBeInTheDocument();
    const row = (id: string) =>
      document.querySelector(`[data-message-id="${id}"]`) as HTMLElement;

    // Edit own message.
    await user.click(within(row('m-mine')).getByRole('button', { name: 'Message actions' }));
    let menu = await screen.findByRole('dialog', { name: 'Message actions' });
    await user.click(within(menu).getByRole('button', { name: 'Edit message' }));
    const editArea = await screen.findByLabelText('Edit message');
    await user.clear(editArea);
    await user.type(editArea, 'Mine edited');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Message updated.')).toBeInTheDocument();
    expect(await within(row('m-mine')).findByText('Mine edited')).toBeInTheDocument();
    await waitFor(async () => {
      const saved = await db.messages.get('m-mine');
      expect(saved?.text).toBe('Mine edited');
      expect(saved?.editedAt).toBeTruthy();
    });

    // Delete own message.
    await user.click(within(row('m-mine')).getByRole('button', { name: 'Message actions' }));
    menu = await screen.findByRole('dialog', { name: 'Message actions' });
    await user.click(within(menu).getByRole('button', { name: 'Delete message' }));
    const deleteConfirm = await screen.findByRole('dialog', { name: 'Delete message?' });
    await user.click(within(deleteConfirm).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Message deleted.')).toBeInTheDocument();
    await waitFor(async () => {
      expect((await db.messages.get('m-mine'))?.deletedAt).toBeTruthy();
    });
    expect(
      await within(row('m-mine')).findByText('This message was deleted.'),
    ).toBeInTheDocument();

    // Reply to an incoming message.
    await user.click(within(row('m-other')).getByRole('button', { name: 'Message actions' }));
    menu = await screen.findByRole('dialog', { name: 'Message actions' });
    await user.click(within(menu).getByRole('button', { name: 'Reply' }));
    expect(await screen.findByText('Replying to')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Message'), 'Reply body');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(async () => {
      const rows = await db.messages.toArray();
      const reply = rows.find((entry) => entry.text === 'Reply body');
      expect(reply?.replyToMessageId).toBe('m-other');
      expect(reply?.replyToPreview).toBe('Original from Kofi');
      expect(reply?.status).toBe('sent');
    });

    // Copy text.
    await user.click(within(row('m-other')).getByRole('button', { name: 'Message actions' }));
    menu = await screen.findByRole('dialog', { name: 'Message actions' });
    await user.click(within(menu).getByRole('button', { name: 'Copy text' }));
    expect(writeText).toHaveBeenCalledWith('Original from Kofi');
    expect(await screen.findByText('Message copied.')).toBeInTheDocument();

    // Forward to another conversation.
    await user.click(within(row('m-other')).getByRole('button', { name: 'Message actions' }));
    menu = await screen.findByRole('dialog', { name: 'Message actions' });
    await user.click(within(menu).getByRole('button', { name: 'Forward' }));
    const forwardDialog = await screen.findByRole('dialog', { name: 'Forward message' });
    await user.click(within(forwardDialog).getByRole('button', { name: /Esi Owusu/ }));
    await user.click(within(forwardDialog).getByRole('button', { name: /Forward \(1\)/ }));
    expect(await screen.findByText('Message forwarded.')).toBeInTheDocument();
    await waitFor(async () => {
      const rows = await db.messages.toArray();
      const forwarded = rows.find(
        (entry) => entry.chatId === 'c-other' && entry.text === 'Original from Kofi',
      );
      expect(forwarded?.forwardedFromName).toBe('Kofi Boateng');
      expect(forwarded?.status).not.toBe('sending');
    });

    // Details sheet shows sender, id and receipt info for own messages.
    await user.click(within(row('m-other')).getByRole('button', { name: 'Message actions' }));
    menu = await screen.findByRole('dialog', { name: 'Message actions' });
    await user.click(within(menu).getByRole('button', { name: 'Details' }));
    const details = await screen.findByRole('dialog', { name: 'Message details' });
    expect(within(details).getByText('Kofi Boateng')).toBeInTheDocument();
    expect(within(details).getByText('m-other')).toBeInTheDocument();
  }, 40_000);
});

describe('messaging workspace — attachments, previews & privacy', () => {
  it('rejects dangerous files and retries a failed upload before sending', async () => {
    const user = userEvent.setup({ delay: null, applyAccept: false });
    renderAt('/chats/c-direct');
    await screen.findByLabelText('Message');
    const input = screen.getByLabelText(
      'Attach photos, videos or documents',
    ) as HTMLInputElement;

    await user.upload(
      input,
      new File(['<script>alert(1)</script>'], 'virus.exe', {
        type: 'application/octet-stream',
      }),
    );
    expect(
      await screen.findByText('"virus.exe" is a blocked file type and can\'t be shared.'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Pending attachments')).not.toBeInTheDocument();

    // Simulate a FileReader failure once, then retry successfully.
    const originalRead = FileReader.prototype.readAsDataURL;
    const readSpy = vi
      .spyOn(FileReader.prototype, 'readAsDataURL')
      .mockImplementationOnce(function (this: FileReader) {
        this.onerror?.call(this, new ProgressEvent('error') as ProgressEvent<FileReader>);
      });
    await user.upload(
      input,
      new File(['fake-png-bytes'], 'photo.png', { type: 'image/png' }),
    );

    const pending = await screen.findByLabelText('Pending attachments');
    expect(await within(pending).findByText('could not read file')).toBeInTheDocument();
    await waitFor(() => {
      const chip = pending.querySelector('[data-pending-status]') as HTMLElement;
      expect(chip.dataset.pendingStatus).toBe('failed');
    });
    await user.click(within(pending).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      const chip = pending.querySelector('[data-pending-status]') as HTMLElement;
      expect(chip.dataset.pendingStatus).toBe('ready');
      expect(within(pending).getByText(/Ready/)).toBeInTheDocument();
    });
    readSpy.mockRestore();
    expect(FileReader.prototype.readAsDataURL).toBe(originalRead);

    await user.type(screen.getByLabelText('Message'), 'Retry works');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(async () => {
      const rows = await db.messages.toArray();
      expect(rows).toHaveLength(1);
      expect(rows[0].text).toBe('Retry works');
      expect(rows[0].status).toBe('sent');
      expect((rows[0].attachments as MessageAttachment[])[0].name).toBe('photo.png');
    });
    expect(await screen.findByRole('button', { name: 'Open photo.png' })).toBeInTheDocument();
  }, 30_000);

  it('multi-selects files, previews and removes pending items before sending images and documents', async () => {
    const user = userEvent.setup({ delay: null });
    renderAt('/chats/c-direct');
    await screen.findByLabelText('Message');
    const input = screen.getByLabelText(
      'Attach photos, videos or documents',
    ) as HTMLInputElement;
    await user.upload(input, [
      new File(['img-a'], 'a.png', { type: 'image/png' }),
      new File(['img-b'], 'b.png', { type: 'image/png' }),
      new File(['%PDF-1.4'], 'brief.pdf', { type: 'application/pdf' }),
    ]);
    const pending = await screen.findByLabelText('Pending attachments');
    await waitFor(() => {
      expect(within(pending).getByText('a.png')).toBeInTheDocument();
      expect(within(pending).getByText('b.png')).toBeInTheDocument();
      expect(within(pending).getByText('brief.pdf')).toBeInTheDocument();
      expect(within(pending).getAllByText(/Ready/)).toHaveLength(3);
    });
    await user.click(within(pending).getByRole('button', { name: 'Remove b.png' }));
    expect(within(pending).queryByText('b.png')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Message'), 'Files incoming');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(async () => {
      const rows = await db.messages.toArray();
      expect(rows).toHaveLength(1);
      expect(rows[0].text).toBe('Files incoming');
      expect(rows[0].status).toBe('sent');
      const atts = rows[0].attachments as MessageAttachment[];
      expect(atts.map((att) => att.name)).toEqual(['a.png', 'brief.pdf']);
      expect(atts.map((att) => att.kind)).toEqual(['image', 'document']);
    });
    const sentRow = document.querySelector('[data-message-id]') as HTMLElement;
    expect(within(sentRow).getByRole('button', { name: 'Open a.png' })).toBeInTheDocument();
    expect(
      within(sentRow).getByRole('button', { name: 'Preview brief.pdf' }),
    ).toBeInTheDocument();
  }, 30_000);

  it('opens image lightbox, video modal and safe document previews with authorized downloads', async () => {
    const user = userEvent.setup({ delay: null });
    const anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const attachments: MessageAttachment[] = [
      {
        id: 'att-img-1',
        name: 'Party.webp',
        url: '/seed/images/social-party-group.webp',
        kind: 'image',
        mime: 'image/webp',
        size: 12_000,
      },
      {
        id: 'att-img-2',
        name: 'Crowd.webp',
        url: '/seed/images/social-live-rap.webp',
        kind: 'image',
        mime: 'image/webp',
        size: 13_000,
      },
      {
        id: 'att-vid',
        name: 'aftermovie.mp4',
        url: '/seed/videos/social-concert-stage.mp4',
        kind: 'video',
        mime: 'video/mp4',
        size: 400_000,
      },
      {
        id: 'att-pdf',
        name: 'brief.pdf',
        url: '/seed/docs/highlife-night-brief.pdf',
        kind: 'document',
        mime: 'application/pdf',
        size: 2_048,
      },
      {
        id: 'att-csv',
        name: 'schedule.csv',
        url: CSV_URL,
        kind: 'document',
        mime: 'text/csv',
        size: 32,
      },
      {
        id: 'att-ppt',
        name: 'slides.pptx',
        url: 'data:application/vnd.openxmlformats-officedocument.presentationml.presentation;base64,AAAA',
        kind: 'document',
        mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        size: 4_096,
      },
    ];
    await putMessage({
      id: 'm-rich',
      chatId: 'c-direct',
      senderId: 'u2',
      text: 'Shared files from the event',
      attachments,
      timestamp: new Date(),
    });
    renderAt('/chats/c-direct');
    expect(await screen.findByText('Shared files from the event')).toBeInTheDocument();
    const row = document.querySelector('[data-message-id="m-rich"]') as HTMLElement;

    // Image gallery lightbox + authorized download.
    await user.click(within(row).getByRole('button', { name: 'Open Party.webp' }));
    let viewer = await screen.findByRole('dialog', { name: 'Image viewer' });
    expect(within(viewer).getByText('1 / 2')).toBeInTheDocument();
    await user.click(within(viewer).getByRole('button', { name: 'Download Party.webp' }));
    expect(await screen.findByText('Downloading Party.webp')).toBeInTheDocument();
    expect(anchorClick).toHaveBeenCalled();
    await user.click(within(viewer).getByRole('button', { name: 'Next image' }));
    expect(within(viewer).getByText('2 / 2')).toBeInTheDocument();
    expect(within(viewer).getByAltText('Crowd.webp')).toBeInTheDocument();
    await user.click(within(viewer).getByRole('button', { name: 'Close image viewer' }));

    // Inline video never autoplays; larger video modal never autoplays either.
    const inlineVideo = within(row).getByLabelText(
      'Video aftermovie.mp4',
    ) as HTMLVideoElement;
    expect(inlineVideo.autoplay).toBe(false);
    expect(inlineVideo.hasAttribute('autoplay')).toBe(false);
    await user.click(
      within(row).getByRole('button', { name: 'Open larger video aftermovie.mp4' }),
    );
    viewer = await screen.findByRole('dialog', { name: 'Video viewer: aftermovie.mp4' });
    const largeVideo = viewer.querySelector('video') as HTMLVideoElement;
    expect(largeVideo).not.toBeNull();
    expect(largeVideo.autoplay).toBe(false);
    expect(largeVideo.hasAttribute('autoplay')).toBe(false);
    await user.click(within(viewer).getByRole('button', { name: 'Close video viewer' }));

    // PDF preview uses the browser's built-in viewer on the validated URL only
    // (Chromium blocks that viewer inside a sandboxed frame) and downloads through auth.
    await user.click(within(row).getByRole('button', { name: 'Preview brief.pdf' }));
    let preview = await screen.findByRole('dialog', { name: 'brief.pdf' });
    const iframe = within(preview).getByTitle('Preview of brief.pdf');
    expect(iframe).toHaveAttribute('src', '/seed/docs/highlife-night-brief.pdf');
    expect(iframe).not.toHaveAttribute('srcdoc');
    const before = anchorClick.mock.calls.length;
    await user.click(within(preview).getByRole('button', { name: 'Download' }));
    expect(await screen.findByText('Downloading brief.pdf')).toBeInTheDocument();
    await waitFor(() => expect(anchorClick.mock.calls.length).toBeGreaterThan(before));
    await closeTopDialog(user);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'brief.pdf' })).not.toBeInTheDocument();
    });

    // CSV preview decodes into inert plain text.
    await user.click(within(row).getByRole('button', { name: 'Preview schedule.csv' }));
    preview = await screen.findByRole('dialog', { name: 'schedule.csv' });
    expect(await within(preview).findByText(/slot,time/)).toBeInTheDocument();
    expect(within(preview).getByText(/1,8:00 PM/)).toBeInTheDocument();
    await closeTopDialog(user);
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'schedule.csv' })).not.toBeInTheDocument();
    });

    // Office files are never rendered inline; they show metadata + download only.
    await user.click(within(row).getByRole('button', { name: 'Preview slides.pptx' }));
    preview = await screen.findByRole('dialog', { name: 'slides.pptx' });
    expect(
      within(preview).getByText("Preview isn't available for this file type"),
    ).toBeInTheDocument();
    expect(within(preview).queryByRole('iframe')).not.toBeInTheDocument();
  }, 40_000);

  it('denies access to a private thread and its attachments for non-members', async () => {
    await putMessage({
      id: 'm-private',
      chatId: 'c-direct',
      senderId: 'u2',
      text: 'Members only note',
      attachments: [
        {
          id: 'att-img-1',
          name: 'Party.png',
          url: '/seed/images/social-party-group.webp',
          kind: 'image',
          mime: 'image/webp',
          size: 12_000,
        },
      ],
      timestamp: new Date(),
    });
    await setSessionUid('outsider');
    renderAt('/chats/c-direct');

    expect(await screen.findByText('Conversation unavailable')).toBeInTheDocument();
    expect(screen.queryByText('Members only note')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open Party.png' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();
  }, 30_000);
});

describe('messaging workspace — responsive info panel & long conversations', () => {
  it('starts with the info panel collapsed on mobile and toggles it from the header', async () => {
    const user = userEvent.setup({ delay: null });
    window.innerWidth = 375;
    await putMessage({
      id: 'm-hello',
      chatId: 'c-direct',
      senderId: 'u2',
      text: 'Hello there',
      timestamp: new Date(),
    });
    renderAt('/chats/c-direct');
    expect(await screen.findByText('Hello there')).toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: 'Show conversation details' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('heading', { name: 'Details' })).not.toBeInTheDocument();

    await user.click(toggle);
    const hide = await screen.findByRole('button', { name: 'Hide conversation details' });
    expect(hide).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('heading', { name: 'Details' }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Mute notifications').length).toBeGreaterThan(0);

    await user.click(screen.getAllByRole('button', { name: 'Close details' })[0]);
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Show conversation details' }),
      ).toHaveAttribute('aria-expanded', 'false');
    });
    expect(screen.queryByRole('heading', { name: 'Details' })).not.toBeInTheDocument();
  }, 30_000);

  it('renders a long conversation and keeps new messages after reload', async () => {
    const user = userEvent.setup({ delay: null });
    const base = Date.now() - 200_000;
    const rows = Array.from({ length: 150 }, (_, index) =>
      messageRow({
        id: `m-bulk-${index + 1}`,
        chatId: 'c-direct',
        senderId: index % 2 === 0 ? 'u2' : 'u1',
        text: `Bulk message ${index + 1}`,
        timestamp: new Date(base + index * 1_000),
        deliveredBy: index % 2 === 0 ? [] : ['u2'],
        readBy: index % 2 === 0 ? ['u1'] : ['u2'],
      }),
    );
    await db.messages.bulkPut(rows);

    const first = renderAt('/chats/c-direct');
    expect(await screen.findByText('Bulk message 150')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-message-id]')).toHaveLength(150);

    await user.type(screen.getByLabelText('Message'), 'Persisted after reload');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(
      async () => {
        expect(await db.messages.count()).toBe(151);
        const sent = await db.messages.toArray();
        expect(sent.find((row) => row.text === 'Persisted after reload')?.status).toBe('sent');
      },
      { timeout: 10_000 },
    );
    first.unmount();

    renderAt('/chats/c-direct');
    expect(await screen.findByText('Persisted after reload')).toBeInTheDocument();
    expect(await screen.findByText('Bulk message 1')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-message-id]')).toHaveLength(151);
  }, 40_000);
});
