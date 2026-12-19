import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft2,
  ArrowRotateLeft,
  Calendar,
  Check,
  CloseCircle,
  Copy,
  DocumentText,
  Edit2,
  Flag,
  Gallery,
  InfoCircle,
  Lock,
  Messages2,
  Paperclip2,
  Play,
  Send,
  Share,
  Trash,
  Warning2,
} from 'iconsax-react';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { chatService, chatMemberIds } from '../../services/chatService';
import {
  CHAT_ATTACHMENT_ACCEPT,
  CHAT_ATTACHMENT_LIMITS,
  ChatAttachmentError,
  formatBytes,
  readChatAttachmentWithProgress,
  triggerAttachmentDownload,
  validateChatAttachmentBatch,
  type ChatAttachmentKind,
} from '../../lib/chatMedia';
import { computeMessageStatus, replyPreviewFor, statusLabelFor } from '../../lib/chatDelivery';
import { loadChatDraft, saveChatDraft } from '../../lib/chatDrafts';
import { id } from '../../lib/ids';
import { Message, type MessageAttachment } from '../../models';
import {
  Avatar,
  Button,
  ConfirmDialog,
  CoverMedia,
  Sheet,
  Skeleton,
  Spinner,
} from '../../components/ui';
import { EventReportDialog } from '../../components/EventReportDialog';
import {
  useChatHeader,
  useChatMeta,
  useChatRow,
  useChats,
  usePresenceMap,
  useThreadMessages,
  useUserDirectory,
  type ThreadMessage,
} from '../../components/SocialData';
import { ConversationListPane } from '../../components/chat/ConversationListPane';
import { ChatInfoPanel } from '../../components/chat/ChatInfoPanel';
import { MessageBubble, CHAT_GROUP_WINDOW_MS, sameDay } from '../../components/chat/MessageBubble';
import { ChatImageLightbox, ChatVideoModal } from '../../components/chat/ChatMediaViewer';
import { DocumentPreviewSheet } from '../../components/chat/DocumentPreviewSheet';

interface PendingAttachment {
  key: string;
  file: File;
  name: string;
  size: number;
  kind: ChatAttachmentKind;
  status: 'uploading' | 'ready' | 'failed';
  progress: number;
  attachment?: MessageAttachment;
  error?: string;
}

type MenuAction = 'pin' | 'reply' | 'copy' | 'edit' | 'forward' | 'details' | 'delete' | 'report';

const MONTHS3 = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function dateSeparatorLabel(value: Date): string {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const diff = Math.round((today.getTime() - day.getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  const short = `${value.getDate()} ${MONTHS3[value.getMonth()]}`;
  return value.getFullYear() === now.getFullYear() ? short : `${short} ${value.getFullYear()}`;
}

function fullTimestamp(value: Date): string {
  try {
    return value.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return value.toISOString();
  }
}

export default function ChatThreadScreen() {
  const { chatId = '' } = useParams();
  const { uid } = useAuth();
  const navigate = useNavigate();
  const { success, error } = useToast();

  const [draft, setDraft] = useState(() => loadChatDraft(chatId));
  const [replyTo, setReplyTo] = useState<ThreadMessage | null>(null);
  const [editingItem, setEditingItem] = useState<ThreadMessage | null>(null);
  const [editText, setEditText] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const [sending, setSending] = useState(false);

  const [menuItem, setMenuItem] = useState<ThreadMessage | null>(null);
  const [detailsItem, setDetailsItem] = useState<ThreadMessage | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ThreadMessage | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [reportMessage, setReportMessage] = useState<ThreadMessage | null>(null);
  const [forwardItem, setForwardItem] = useState<ThreadMessage | null>(null);
  const [forwardSelected, setForwardSelected] = useState<string[]>([]);
  const [forwarding, setForwarding] = useState(false);

  const [lightbox, setLightbox] = useState<{
    messageId: string;
    attachments: MessageAttachment[];
    index: number;
  } | null>(null);
  const [videoModal, setVideoModal] = useState<{
    messageId: string;
    attachment: MessageAttachment;
  } | null>(null);
  const [docPreview, setDocPreview] = useState<{
    messageId: string;
    attachment: MessageAttachment;
  } | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [infoOpen, setInfoOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 768,
  );
  const [offlineHint, setOfflineHint] = useState<boolean>(
    typeof navigator !== 'undefined' && navigator.onLine === false,
  );

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const attachInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeChatIdRef = useRef(chatId);

  useEffect(() => {
    activeChatIdRef.current = chatId;
  }, [chatId]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onOnline = () => setOfflineHint(false);
    const onOffline = () => setOfflineHint(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // ---- data streams (scoped: each region handles its own loading) --------
  const chatRow = useChatRow(chatId);
  const {
    title: headerTitle,
    coverUrl: headerCover,
    peerId: headerPeerId,
  } = useChatHeader(chatId, uid);
  const { data: allChats, error: chatsError } = useChats(uid);
  const allMeta = useChatMeta(allChats, uid);
  const meta = allMeta[chatId];
  const threadState = useThreadMessages(chatId, uid);
  const messages = threadState.data;

  const memberIds = useMemo(() => chatMemberIds(chatRow), [chatRow]);
  const isDirect = meta?.isDirect === true || chatRow?.type === 'direct';
  const isMember = Boolean(uid && chatRow && memberIds.includes(uid));
  const accessDenied =
    chatRow === null ||
    (chatRow !== undefined && !isMember) ||
    threadState.error ||
    (chatsError && chatRow === null);

  const peerId = meta?.peerId ?? (isDirect ? headerPeerId : null);
  const presence = usePresenceMap(peerId ? [peerId] : []);
  const peerOnline = peerId ? presence[peerId] === true : false;
  const title = meta?.title && meta.title.trim().length > 0 ? meta.title : headerTitle;
  const coverUrl = meta?.coverUrl && meta.coverUrl.trim().length > 0 ? meta.coverUrl : headerCover;
  const eventId =
    typeof chatRow?.eventId === 'string' && chatRow.eventId !== '' ? chatRow.eventId : null;
  const organizerId = typeof chatRow?.organizerId === 'string' ? chatRow.organizerId : '';
  const createdBy = typeof chatRow?.createdBy === 'string' ? chatRow.createdBy : '';
  const isOrganizer = Boolean(uid && uid === (createdBy || organizerId));
  const readOnly = chatRow?.readOnly === true;

  const senderIds = useMemo(() => {
    const set = new Set<string>();
    for (const item of messages ?? []) set.add(item.message.senderId);
    if (uid) set.add(uid);
    return [...set];
  }, [messages, uid]);
  const directory = useUserDirectory(senderIds);

  const lastMessageId =
    messages && messages.length > 0 ? messages[messages.length - 1].message.id : '';
  const messageCount = messages?.length ?? 0;

  // Reset transient state + restore per-conversation draft on switch.
  useEffect(() => {
    setDraft(loadChatDraft(chatId));
    setReplyTo(null);
    setEditingItem(null);
    setEditText('');
    setPending([]);
    setMenuItem(null);
    setDetailsItem(null);
    setDeleteTarget(null);
    setReportMessage(null);
    setForwardItem(null);
    setForwardSelected([]);
    setLightbox(null);
    setVideoModal(null);
    setDocPreview(null);
    setSending(false);
  }, [chatId]);

  // Auto-grow the composer textarea up to its max height.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const next = Math.min(el.scrollHeight || 0, 144);
    el.style.height = `${Math.max(next, 24)}px`;
    el.style.overflowY = (el.scrollHeight || 0) > 144 ? 'auto' : 'hidden';
  }, [draft, chatId]);

  // Mark incoming messages read while this conversation is open.
  useEffect(() => {
    if (!uid || !chatId || accessDenied || !isMember) return;
    void chatService.markThreadRead(chatId, uid).catch(() => undefined);
  }, [chatId, uid, accessDenied, isMember, lastMessageId, messageCount]);

  // Keep the latest message in view.
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [chatId, lastMessageId, messageCount]);

  const uploading = pending.some((item) => item.status === 'uploading');
  const hasFailedUpload = pending.some((item) => item.status === 'failed');
  const readyAttachments = pending
    .filter((item) => item.status === 'ready' && item.attachment)
    .map((item) => item.attachment as MessageAttachment);
  const canSend =
    isMember &&
    !readOnly &&
    !sending &&
    !uploading &&
    !hasFailedUpload &&
    (draft.trim().length > 0 || readyAttachments.length > 0);

  function updateDraft(value: string) {
    setDraft(value);
    saveChatDraft(chatId, value);
  }

  function uploadPending(key: string, file: File) {
    setPending((prev) =>
      prev.map((item) =>
        item.key === key
          ? { ...item, status: 'uploading', progress: 0, error: undefined }
          : item,
      ),
    );
    void readChatAttachmentWithProgress(
      file,
      (percent) => {
        setPending((prev) =>
          prev.map((item) => (item.key === key ? { ...item, progress: percent } : item)),
        );
      },
      CHAT_ATTACHMENT_LIMITS,
    )
      .then((attachment) => {
        setPending((prev) =>
          prev.map((item) =>
            item.key === key
              ? {
                  ...item,
                  status: 'ready',
                  progress: 100,
                  attachment: { ...attachment, id: key },
                }
              : item,
          ),
        );
      })
      .catch((err: unknown) => {
        setPending((prev) =>
          prev.map((item) =>
            item.key === key
              ? {
                  ...item,
                  status: 'failed',
                  error: err instanceof Error ? err.message : 'Upload failed.',
                }
              : item,
          ),
        );
      });
  }

  function pickAttachments(files: FileList | null) {
    if (!files || files.length === 0) return;
    const candidates = Array.from(files);
    if (attachInputRef.current) attachInputRef.current.value = '';
    const existing = pending
      .filter((item) => item.status !== 'failed')
      .map((item) => ({ size: item.size }));
    const accepted: Array<{ file: File; kind: ChatAttachmentKind }> = [];
    const errors: string[] = [];
    for (const file of candidates) {
      try {
        const [classified] = validateChatAttachmentBatch([file], existing);
        accepted.push({ file, kind: classified.kind });
        existing.push({ size: file.size });
      } catch (err: unknown) {
        errors.push(
          err instanceof ChatAttachmentError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'File not allowed.',
        );
      }
    }
    if (errors.length > 0) {
      error(errors.length === 1 ? errors[0] : `${errors[0]} (+${errors.length - 1} more)`);
    }
    if (accepted.length === 0) return;
    const added: PendingAttachment[] = accepted.map(({ file, kind }) => ({
      key: id('att'),
      file,
      name: file.name || 'Attachment',
      size: file.size,
      kind,
      status: 'uploading',
      progress: 0,
    }));
    setPending((prev) => [...prev, ...added]);
    for (const item of added) uploadPending(item.key, item.file);
  }

  function removePending(key: string) {
    setPending((prev) => prev.filter((item) => item.key !== key));
  }

  async function send() {
    if (!uid || sending || !canSend) return;
    const sentDraft = draft;
    const sentAttachments = readyAttachments;
    const sentReply = replyTo;
    const sentPending = pending;
    const targetChatId = chatId;
    const text = draft.trim();
    const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;

    setSending(true);
    updateDraft('');
    setPending([]);
    setReplyTo(null);
    try {
      const message = new Message({
        id: '',
        chatId: targetChatId,
        senderId: uid,
        text,
        timestamp: new Date(),
        status: 'sending',
        clientId: id('clt'),
        attachments: sentAttachments,
        replyToMessageId: sentReply?.message.id,
        replyToPreview: sentReply ? replyPreviewFor(sentReply.message) : undefined,
      });
      await chatService.sendMessage(targetChatId, message);
      if (offlineNow) {
        success('You are offline — message saved to send when you reconnect.');
      }
    } catch (err: unknown) {
      if (activeChatIdRef.current === targetChatId) {
        setDraft((current) => {
          if (current.length > 0) return current;
          saveChatDraft(targetChatId, sentDraft);
          return sentDraft;
        });
        setPending((current) => (current.length === 0 ? sentPending : current));
        setReplyTo((current) => current ?? sentReply);
      }
      error(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  }

  async function retryMessage(item: ThreadMessage) {
    if (!uid) return;
    try {
      await chatService.retryMessage(item.message.id, uid);
      success('Message queued to resend.');
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not retry message.');
    }
  }

  async function downloadAttachment(messageId: string, attachment: MessageAttachment) {
    if (!uid || downloadingId !== null) return;
    setDownloadingId(attachment.id);
    try {
      const authorized = await chatService.authorizeAttachment(messageId, attachment.id, uid);
      triggerAttachmentDownload(authorized);
      success(`Downloading ${authorized.name}`);
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not download this attachment.');
    } finally {
      setDownloadingId(null);
    }
  }

  async function saveEdit() {
    if (!uid || !editingItem || editSaving) return;
    setEditSaving(true);
    try {
      await chatService.editMessage(editingItem.message.id, uid, editText);
      success('Message updated.');
      setEditingItem(null);
      setEditText('');
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not edit message.');
    } finally {
      setEditSaving(false);
    }
  }

  async function confirmDelete() {
    if (!uid || !deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await chatService.deleteMessage(deleteTarget.message.id, uid);
      success('Message deleted.');
      setDeleteTarget(null);
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not delete message.');
    } finally {
      setDeleteBusy(false);
    }
  }

  async function handleMenuAction(action: MenuAction) {
    const target = menuItem;
    setMenuItem(null);
    if (!target || !uid) return;
    if (action === 'pin') {
      try {
        const next = await chatService.togglePin(target.message.id, uid);
        success(next ? 'Message pinned.' : 'Message unpinned.');
      } catch (err: unknown) {
        error(err instanceof Error ? err.message : 'Could not pin message.');
      }
      return;
    }
    if (action === 'reply') {
      setEditingItem(null);
      setEditText('');
      setReplyTo(target);
      textareaRef.current?.focus();
      return;
    }
    if (action === 'copy') {
      const text = target.message.text ?? '';
      if (text.trim().length === 0) {
        error('No text to copy.');
        return;
      }
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const area = document.createElement('textarea');
          area.value = text;
          area.style.position = 'fixed';
          area.style.opacity = '0';
          document.body.appendChild(area);
          area.select();
          document.execCommand('copy');
          area.remove();
        }
        success('Message copied.');
      } catch {
        error('Could not copy message.');
      }
      return;
    }
    if (action === 'edit') {
      setReplyTo(null);
      setEditingItem(target);
      setEditText(target.message.text ?? '');
      return;
    }
    if (action === 'forward') {
      setForwardItem(target);
      setForwardSelected([]);
      return;
    }
    if (action === 'details') {
      setDetailsItem(target);
      return;
    }
    if (action === 'report') {
      setReportMessage(target);
      return;
    }
    if (action === 'delete') {
      setDeleteTarget(target);
    }
  }

  async function submitForward() {
    if (!uid || !forwardItem || forwarding) return;
    if (forwardSelected.length === 0) {
      error('Choose a conversation to forward to.');
      return;
    }
    setForwarding(true);
    try {
      await chatService.forwardMessage(forwardItem.message.id, uid, forwardSelected);
      success(
        forwardSelected.length === 1
          ? 'Message forwarded.'
          : `Message forwarded to ${forwardSelected.length} conversations.`,
      );
      setForwardItem(null);
      setForwardSelected([]);
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not forward message.');
    } finally {
      setForwarding(false);
    }
  }

  const forwardTargets = useMemo(
    () => (allChats ?? []).filter((chat) => chat.id !== chatId),
    [allChats, chatId],
  );

  const pinnedItems = (messages ?? []).filter((item) => item.pinned && !item.message.deletedAt);
  const chatTitle = title || 'Conversation';

  return (
    <div className="flex h-full min-h-0 min-w-0 overflow-hidden bg-background">
      {/* Region 1 — conversation list (desktop) */}
      <div className="hidden min-h-0 w-[340px] shrink-0 border-r border-border desktop:flex">
        {uid && (
          <ConversationListPane
            uid={uid}
            activeChatId={chatId}
            className="w-full border-r-0"
          />
        )}
      </div>

      {/* Region 2 — active conversation */}
      <section className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-neutralbg">
        {/* Header */}
        <header className="flex shrink-0 items-center gap-2 border-b border-border bg-surface px-2.5 py-2 tablet:px-4">
          <button
            type="button"
            aria-label="Back to conversations"
            title="Back to conversations"
            onClick={() => navigate('/chats')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-textprimary transition-colors duration-200 hover:bg-primary-6 hover:text-primary desktop:hidden"
          >
            <ArrowLeft2 size={19} />
          </button>

          {chatRow === undefined ? (
            <Skeleton radius="rounded-full" className="h-10 w-10" />
          ) : (
            <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-skeleton">
              {coverUrl.trim().length > 0 ? (
                isDirect ? (
                  <img src={coverUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <CoverMedia url={coverUrl} className="h-full w-full object-cover" />
                )
              ) : (
                <Calendar size={18} className="text-textmuted" />
              )}
              {isDirect && peerOnline && (
                <span
                  className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-surface bg-success"
                  aria-label="Online"
                  title="Online"
                />
              )}
            </span>
          )}

          <div className="min-w-0 flex-1">
            {chatRow === undefined ? (
              <span className="block space-y-1.5" aria-label="Loading conversation">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-2.5 w-20" />
              </span>
            ) : (
              <>
                {isDirect && peerId ? (
                  <Link
                    to={`/u/${peerId}`}
                    className="block max-w-full truncate text-[14.5px] font-bold text-textprimary hover:text-primary"
                  >
                    {chatTitle}
                  </Link>
                ) : eventId ? (
                  <Link
                    to={`/event/${eventId}`}
                    className="block max-w-full truncate text-[14.5px] font-bold text-textprimary hover:text-primary"
                  >
                    {chatTitle}
                  </Link>
                ) : (
                  <p className="max-w-full truncate text-[14.5px] font-bold text-textprimary">
                    {chatTitle}
                  </p>
                )}
                <p className="max-w-full truncate text-[11px] text-textmuted">
                  {isDirect
                    ? peerOnline
                      ? 'Online'
                      : 'Offline'
                    : `${memberIds.length} member${memberIds.length === 1 ? '' : 's'}`}
                  {meta?.muted ? ' · Muted' : ''}
                </p>
              </>
            )}
          </div>

          {isDirect && peerId && (
            <Link
              to={`/u/${peerId}`}
              aria-label="View profile"
              title="View profile"
              className="hidden h-9 shrink-0 items-center rounded-pill bg-primary-6 px-3 text-[12px] font-semibold text-primary transition-colors duration-200 hover:bg-primary-10 tablet:inline-flex"
            >
              Profile
            </Link>
          )}

          <button
            type="button"
            aria-label={infoOpen ? 'Hide conversation details' : 'Show conversation details'}
            aria-expanded={infoOpen}
            title="Conversation details"
            onClick={() => setInfoOpen((value) => !value)}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-200 ${
              infoOpen
                ? 'bg-primary-6 text-primary'
                : 'text-textmuted hover:bg-primary-6 hover:text-primary'
            }`}
          >
            <InfoCircle size={20} />
          </button>
        </header>

        {accessDenied ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2.5 px-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface text-danger shadow-card">
              <Lock size={22} />
            </span>
            <p className="text-subtitle text-textprimary">Conversation unavailable</p>
            <p className="max-w-[340px] text-body text-textmuted">
              This conversation may have been removed, or you do not have permission to view it.
            </p>
            <Button onClick={() => navigate('/chats')} icon={<Messages2 size={17} />}>
              Back to messages
            </Button>
          </div>
        ) : (
          <>
            {/* Messages */}
            <div
              ref={scrollRef}
              className="eh-chat-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-2 tablet:px-5"
              aria-label="Messages"
            >
              {chatRow === undefined || (messages === undefined && !threadState.error) ? (
                <div
                  className="flex h-full flex-col items-center justify-center gap-2.5"
                  role="status"
                  aria-busy="true"
                  aria-label="Loading messages"
                >
                  <Spinner size={28} />
                  <span className="text-caption text-textmuted">Loading messages…</span>
                </div>
              ) : (messages ?? []).length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface text-primary shadow-card">
                    <Messages2 size={22} />
                  </span>
                  <p className="text-body font-bold text-textprimary">No messages yet</p>
                  <p className="max-w-[300px] text-caption text-textmuted">
                    Say hello or share a photo, video or document to start the conversation.
                  </p>
                </div>
              ) : (
                <div className="mx-auto flex w-full max-w-[880px] flex-col">
                  {pinnedItems.length > 0 && (
                    <div className="sticky top-0 z-10 mb-2 rounded-md border border-primary/20 bg-surface/95 px-3 py-2 shadow-card backdrop-blur-sm">
                      <div className="flex items-center gap-1.5">
                        <Flag size={13} className="shrink-0 text-primary" />
                        <span className="text-[11px] font-bold text-primary">
                          Pinned message{pinnedItems.length === 1 ? '' : 's'}
                        </span>
                      </div>
                      <p className="eh-msg-text mt-0.5 line-clamp-2 text-[12px] text-textprimary">
                        {replyPreviewFor(pinnedItems[0].message)}
                      </p>
                    </div>
                  )}

                  {(messages ?? []).map((item, index, list) => {
                    const prev = index > 0 ? list[index - 1] : null;
                    const next = index + 1 < list.length ? list[index + 1] : null;
                    const msg = item.message;
                    const dayChanged = prev !== null && !sameDay(prev.message.timestamp, msg.timestamp);
                    const showDate = prev === null || dayChanged;
                    const groupedPrev =
                      prev !== null &&
                      !dayChanged &&
                      prev.message.senderId === msg.senderId &&
                      msg.timestamp.getTime() - prev.message.timestamp.getTime() <
                        CHAT_GROUP_WINDOW_MS;
                    const groupedNext =
                      next !== null &&
                      sameDay(msg.timestamp, next.message.timestamp) &&
                      next.message.senderId === msg.senderId &&
                      next.message.timestamp.getTime() - msg.timestamp.getTime() <
                        CHAT_GROUP_WINDOW_MS;
                    const isMe = msg.senderId === uid;
                    const senderName = isMe
                      ? 'You'
                      : directory[msg.senderId]?.name ?? 'Unknown';
                    const senderAvatarUrl = directory[msg.senderId]?.avatarUrl ?? '';
                    const recipients = memberIds.filter((member) => member !== msg.senderId);
                    const status = isMe
                      ? computeMessageStatus({
                          status: msg.status,
                          recipients,
                          deliveredBy: item.deliveredBy,
                          readBy: item.readBy,
                        })
                      : msg.status;
                    return (
                      <div key={msg.id}>
                        {showDate && (
                          <div className="my-3 flex justify-center">
                            <span className="rounded-pill border border-border bg-surface px-3 py-[4px] text-[11px] font-semibold text-textmuted">
                              {dateSeparatorLabel(msg.timestamp)}
                            </span>
                          </div>
                        )}
                        <MessageBubble
                          item={item}
                          isMe={isMe}
                          senderName={senderName}
                          senderAvatarUrl={senderAvatarUrl}
                          status={status}
                          showSender={!isMe && !groupedPrev}
                          showTime={!groupedNext}
                          showAvatar={!groupedPrev}
                          groupedPrev={groupedPrev}
                          viewerId={uid ?? ''}
                          onOpenMenu={() => setMenuItem(item)}
                          onOpenImage={(messageId, images, startIndex) =>
                            setLightbox({ messageId, attachments: images, index: startIndex })
                          }
                          onOpenVideo={(messageId, attachment) =>
                            setVideoModal({ messageId, attachment })
                          }
                          onPreviewDocument={(messageId, attachment) =>
                            setDocPreview({ messageId, attachment })
                          }
                          onRetry={
                            isMe && status === 'failed'
                              ? () => void retryMessage(item)
                              : undefined
                          }
                        />
                      </div>
                    );
                  })}
                  <div className="h-3" />
                </div>
              )}
            </div>

            {/* Composer */}
            {readOnly ? (
              <div className="flex shrink-0 items-center justify-center gap-2 border-t border-border bg-surface px-4 py-3.5">
                <Lock size={16} className="shrink-0 text-textmuted" />
                <p className="text-[13px] text-textmuted">
                  This event has ended. Chat is now read-only.
                </p>
              </div>
            ) : (
              <footer className="shrink-0 border-t border-border bg-surface px-2.5 pb-2.5 pt-2 tablet:px-4">
                {offlineHint && (
                  <p className="mb-1.5 flex items-center gap-1.5 rounded-base bg-warningbg px-2.5 py-1.5 text-[11px] font-semibold text-warning">
                    <Warning2 size={13} className="shrink-0" />
                    You are offline. Messages will be saved and can be retried when you reconnect.
                  </p>
                )}

                {replyTo !== null && (
                  <div className="mb-1.5 flex items-start gap-2 rounded-base border-l-[3px] border-primary bg-primary-6 px-2.5 py-1.5">
                    <ArrowRotateLeft size={15} className="mt-0.5 shrink-0 text-primary" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-primary">Replying to</p>
                      <p className="eh-msg-text line-clamp-2 text-[12px] text-textmuted">
                        {replyPreviewFor(replyTo.message)}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label="Cancel reply"
                      onClick={() => setReplyTo(null)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-textmuted transition-colors duration-200 hover:bg-surface hover:text-textprimary"
                    >
                      <CloseCircle size={16} />
                    </button>
                  </div>
                )}

                {editingItem !== null && (
                  <div className="mb-1.5 flex items-start gap-2 rounded-base border border-primary/30 bg-primary-6 px-2.5 py-2">
                    <Edit2 size={15} className="mt-1 shrink-0 text-primary" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-primary">Editing message</p>
                      <textarea
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        aria-label="Edit message"
                        rows={2}
                        className="mt-1 w-full resize-none rounded-sm border border-border bg-surface px-2 py-1 text-[13px] text-textprimary focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex shrink-0 flex-col gap-1">
                      <Button
                        size="sm"
                        loading={editSaving}
                        disabled={editText.trim().length === 0}
                        onClick={() => void saveEdit()}
                      >
                        Save
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={editSaving}
                        onClick={() => {
                          setEditingItem(null);
                          setEditText('');
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}

                {pending.length > 0 && (
                  <div className="mb-1.5 flex flex-wrap gap-1.5" aria-label="Pending attachments">
                    {pending.map((item) => (
                      <div
                        key={item.key}
                        data-pending-status={item.status}
                        className={`flex min-w-0 max-w-full items-center gap-2 rounded-md border px-2 py-1.5 ${
                          item.status === 'failed'
                            ? 'border-danger/40 bg-dangerbg/40'
                            : 'border-border bg-neutralbg'
                        }`}
                      >
                        {item.status === 'uploading' ? (
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-surface">
                            <Spinner size={16} />
                          </span>
                        ) : item.status === 'ready' &&
                          item.kind === 'image' &&
                          item.attachment ? (
                          <img
                            src={item.attachment.url}
                            alt=""
                            className="h-9 w-9 shrink-0 rounded-sm object-cover"
                          />
                        ) : (
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm ${
                              item.status === 'failed'
                                ? 'bg-dangerbg text-danger'
                                : 'bg-primary-6 text-primary'
                            }`}
                          >
                            {item.status === 'failed' ? (
                              <Warning2 size={17} />
                            ) : item.kind === 'video' ? (
                              <Play size={16} />
                            ) : item.kind === 'image' ? (
                              <Gallery size={16} />
                            ) : (
                              <DocumentText size={16} />
                            )}
                          </span>
                        )}
                        <span className="min-w-0 w-[124px]">
                          <span className="block truncate text-[12px] font-semibold text-textprimary">
                            {item.name}
                          </span>
                          {item.status === 'uploading' && (
                            <span className="mt-1 flex items-center gap-1.5">
                              <span className="h-1 flex-1 overflow-hidden rounded-pill bg-border">
                                <span
                                  className="block h-full rounded-pill bg-primary transition-[width] duration-150"
                                  style={{ width: `${item.progress}%` }}
                                />
                              </span>
                              <span className="shrink-0 text-[10px] text-textmuted">
                                {item.progress}%
                              </span>
                            </span>
                          )}
                          {item.status === 'ready' && (
                            <span className="block text-[10px] text-textmuted">
                              {formatBytes(item.size)} · Ready
                            </span>
                          )}
                          {item.status === 'failed' && (
                            <span className="block truncate text-[10px] font-semibold text-danger">
                              {item.error ?? 'Upload failed'}
                            </span>
                          )}
                        </span>
                        {item.status === 'failed' && (
                          <button
                            type="button"
                            onClick={() => uploadPending(item.key, item.file)}
                            className="shrink-0 rounded-pill border border-danger/40 px-2 py-[2px] text-[10px] font-bold text-danger hover:bg-dangerbg"
                          >
                            Retry
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Remove ${item.name}`}
                          title="Remove attachment"
                          onClick={() => removePending(item.key)}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-textmuted transition-colors duration-200 hover:bg-surface hover:text-danger"
                        >
                          <CloseCircle size={16} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-end gap-1.5 rounded-[22px] border border-border bg-surface px-1.5 py-1.5 transition-colors duration-200 focus-within:border-primary">
                  <input
                    ref={attachInputRef}
                    type="file"
                    multiple
                    accept={CHAT_ATTACHMENT_ACCEPT}
                    className="hidden"
                    aria-label="Attach photos, videos or documents"
                    onChange={(e) => pickAttachments(e.target.files)}
                  />
                  <button
                    type="button"
                    aria-label="Attach files"
                    title="Attach photos, videos or documents"
                    onClick={() => attachInputRef.current?.click()}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-textmuted transition-colors duration-200 hover:bg-primary-6 hover:text-primary"
                  >
                    {uploading ? <Spinner size={20} /> : <Paperclip2 size={19} />}
                  </button>

                  <textarea
                    ref={textareaRef}
                    value={draft}
                    onChange={(e) => updateDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                    placeholder={
                      hasFailedUpload
                        ? 'Retry or remove the failed attachment to send'
                        : 'Type a message…'
                    }
                    aria-label="Message"
                    rows={1}
                    className="eh-chat-input min-w-0 flex-1 resize-none bg-transparent px-1 py-2 text-body text-textprimary outline-none placeholder:text-textmuted"
                    style={{ maxHeight: 144 }}
                  />

                  <button
                    type="button"
                    onClick={() => void send()}
                    disabled={!canSend}
                    aria-label="Send message"
                    title="Send message"
                    className={`flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-button transition-colors duration-200 ${
                      canSend || sending
                        ? 'bg-primary text-white hover:brightness-95'
                        : 'bg-border text-textmuted'
                    }`}
                  >
                    {sending ? <Spinner size={17} className="text-white" /> : <Send size={17} />}
                    <span>Send</span>
                  </button>
                </div>
              </footer>
            )}
          </>
        )}
      </section>

      {/* Region 3 — collapsible info panel */}
      {isMember && chatRow && uid && !accessDenied && (
        <>
          {infoOpen && (
            <aside className="hidden min-h-0 w-[300px] shrink-0 border-l border-border tablet:flex desktop:w-[320px]">
              <ChatInfoPanel
                chatId={chatId}
                uid={uid}
                chatRow={chatRow}
                meta={meta}
                thread={messages ?? []}
                onClose={() => setInfoOpen(false)}
              />
            </aside>
          )}
          {infoOpen && (
            <div className="fixed inset-0 z-50 flex justify-end tablet:hidden">
              <button
                type="button"
                aria-label="Close conversation details"
                onClick={() => setInfoOpen(false)}
                className="absolute inset-0 bg-black/40"
                tabIndex={-1}
              />
              <div className="relative h-full w-[86vw] max-w-[340px] bg-surface shadow-dark motion-panelin">
                <ChatInfoPanel
                  chatId={chatId}
                  uid={uid}
                  chatRow={chatRow}
                  meta={meta}
                  thread={messages ?? []}
                  onClose={() => setInfoOpen(false)}
                />
              </div>
            </div>
          )}
        </>
      )}

      {/* Message actions sheet */}
      <Sheet
        open={menuItem !== null}
        onClose={() => setMenuItem(null)}
        title="Message actions"
        variant="center"
      >
        {menuItem && uid && (
          <div className="flex flex-col gap-3">
            <p className="eh-msg-text line-clamp-3 rounded-base bg-neutralbg px-3 py-2 text-[13px] text-textmuted">
              {replyPreviewFor(menuItem.message)}
            </p>
            <div className="divide-y divide-border overflow-hidden rounded-base border border-border">
              {isOrganizer && (
                <button
                  type="button"
                  onClick={() => void handleMenuAction('pin')}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6"
                >
                  <Flag size={19} className="text-primary" />
                  {menuItem.pinned ? 'Unpin message' : 'Pin message'}
                </button>
              )}
              {menuItem.message.deletedAt ? (
                <button
                  type="button"
                  onClick={() => void handleMenuAction('details')}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6"
                >
                  <InfoCircle size={19} className="text-primary" />
                  Details
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleMenuAction('reply')}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6"
                  >
                    <ArrowRotateLeft size={19} className="text-primary" />
                    Reply
                  </button>
                  {(menuItem.message.text ?? '').trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleMenuAction('copy')}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6"
                    >
                      <Copy size={19} className="text-primary" />
                      Copy text
                    </button>
                  )}
                  {menuItem.message.senderId === uid && (
                    <>
                      {(menuItem.message.text ?? '').trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleMenuAction('edit')}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6"
                        >
                          <Edit2 size={19} className="text-primary" />
                          Edit message
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleMenuAction('delete')}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left text-body font-semibold text-danger transition-colors duration-200 hover:bg-dangerbg/40"
                      >
                        <Trash size={19} className="text-danger" />
                        Delete message
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleMenuAction('forward')}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6"
                  >
                    <Share size={19} className="text-primary" />
                    Forward
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMenuAction('details')}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6"
                  >
                    <InfoCircle size={19} className="text-primary" />
                    Details
                  </button>
                  {menuItem.message.senderId !== uid && (
                    <button
                      type="button"
                      onClick={() => void handleMenuAction('report')}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6"
                    >
                      <Flag size={19} className="text-danger" />
                      Report message
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </Sheet>

      {/* Message details sheet */}
      <Sheet
        open={detailsItem !== null}
        onClose={() => setDetailsItem(null)}
        title="Message details"
        variant="center"
      >
        {detailsItem && (
          <dl className="divide-y divide-border overflow-hidden rounded-base border border-border text-body">
            <div className="flex items-center justify-between gap-3 bg-surface px-3 py-2.5">
              <dt className="text-textmuted">From</dt>
              <dd className="min-w-0 truncate font-semibold text-textprimary">
                {detailsItem.message.senderId === uid
                  ? 'You'
                  : directory[detailsItem.message.senderId]?.name ?? 'Unknown'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 bg-surface px-3 py-2.5">
              <dt className="text-textmuted">Sent</dt>
              <dd className="font-semibold text-textprimary">
                {fullTimestamp(detailsItem.message.timestamp)}
              </dd>
            </div>
            {detailsItem.message.editedAt && (
              <div className="flex items-center justify-between gap-3 bg-surface px-3 py-2.5">
                <dt className="text-textmuted">Edited</dt>
                <dd className="font-semibold text-textprimary">
                  {fullTimestamp(detailsItem.message.editedAt)}
                </dd>
              </div>
            )}
            {detailsItem.message.senderId === uid && (
              <>
                <div className="flex items-center justify-between gap-3 bg-surface px-3 py-2.5">
                  <dt className="text-textmuted">Status</dt>
                  <dd className="font-semibold text-textprimary">
                    {statusLabelFor(
                      computeMessageStatus({
                        status: detailsItem.message.status,
                        recipients: memberIds.filter(
                          (member) => member !== detailsItem.message.senderId,
                        ),
                        deliveredBy: detailsItem.deliveredBy,
                        readBy: detailsItem.readBy,
                      }),
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 bg-surface px-3 py-2.5">
                  <dt className="text-textmuted">Delivered / read</dt>
                  <dd className="font-semibold text-textprimary">
                    {detailsItem.deliveredBy.filter((member) => member !== detailsItem.message.senderId).length} /{' '}
                    {detailsItem.readBy.filter((member) => member !== detailsItem.message.senderId).length} of{' '}
                    {memberIds.filter((member) => member !== detailsItem.message.senderId).length}
                  </dd>
                </div>
              </>
            )}
            {(detailsItem.message.attachments?.length ?? 0) > 0 && (
              <div className="flex items-start justify-between gap-3 bg-surface px-3 py-2.5">
                <dt className="shrink-0 text-textmuted">Attachments</dt>
                <dd className="min-w-0 text-right font-semibold text-textprimary">
                  {(detailsItem.message.attachments ?? [])
                    .map((attachment) => attachment.name)
                    .join(', ')}
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between gap-3 bg-surface px-3 py-2.5">
              <dt className="text-textmuted">Message ID</dt>
              <dd className="min-w-0 truncate font-mono text-[11px] text-textmuted">
                {detailsItem.message.id}
              </dd>
            </div>
          </dl>
        )}
      </Sheet>

      {/* Forward sheet */}
      <Sheet
        open={forwardItem !== null}
        onClose={() => {
          if (forwarding) return;
          setForwardItem(null);
          setForwardSelected([]);
        }}
        title="Forward message"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={forwarding}
              onClick={() => {
                setForwardItem(null);
                setForwardSelected([]);
              }}
            >
              Cancel
            </Button>
            <Button
              loading={forwarding}
              disabled={forwardSelected.length === 0}
              onClick={() => void submitForward()}
            >
              Forward{forwardSelected.length > 0 ? ` (${forwardSelected.length})` : ''}
            </Button>
          </>
        }
      >
        {forwardItem && (
          <div className="flex flex-col gap-3">
            <p className="eh-msg-text line-clamp-2 rounded-base bg-neutralbg px-3 py-2 text-[12px] text-textmuted">
              {replyPreviewFor(forwardItem.message)}
            </p>
            {forwardTargets.length === 0 ? (
              <p className="rounded-base border border-border bg-neutralbg px-3 py-6 text-center text-caption text-textmuted">
                No other conversations yet. Start a new chat from the messages list to forward this
                message.
              </p>
            ) : (
              <ul className="max-h-[320px] divide-y divide-border overflow-y-auto rounded-base border border-border">
                {forwardTargets.map((chat) => {
                  const entry = allMeta[chat.id];
                  const checked = forwardSelected.includes(chat.id);
                  return (
                    <li key={chat.id}>
                      <button
                        type="button"
                        aria-pressed={checked}
                        onClick={() =>
                          setForwardSelected((prev) =>
                            prev.includes(chat.id)
                              ? prev.filter((value) => value !== chat.id)
                              : [...prev, chat.id],
                          )
                        }
                        className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors duration-150 ${
                          checked ? 'bg-primary-6' : 'hover:bg-neutralbg'
                        }`}
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border ${
                            checked
                              ? 'border-primary bg-primary text-white'
                              : 'border-border bg-surface'
                          }`}
                          aria-hidden="true"
                        >
                          {checked && <Check size={13} />}
                        </span>
                        <Avatar name={entry?.title ?? 'Event chat'} url={entry?.coverUrl ?? ''} size={34} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-textprimary">
                            {entry?.title ?? 'Event chat'}
                          </span>
                          <span className="block truncate text-[11px] text-textmuted">
                            {entry?.isDirect
                              ? entry.online
                                ? 'Online'
                                : 'Direct message'
                              : `${entry?.memberCount ?? 0} members`}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </Sheet>

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete message?"
        body="This message will be replaced with a deleted notice for everyone in the conversation."
        confirmLabel="Delete"
        danger
        loading={deleteBusy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Report message dialog */}
      {reportMessage && (
        <EventReportDialog
          open={reportMessage !== null}
          onClose={() => setReportMessage(null)}
          targetType="message"
          targetId={reportMessage.message.id}
        />
      )}

      {/* Attachment viewers */}
      {lightbox && (
        <ChatImageLightbox
          images={lightbox.attachments.map((attachment) => attachment.url)}
          names={lightbox.attachments.map((attachment) => attachment.name)}
          index={lightbox.index}
          onIndexChange={(next) => setLightbox({ ...lightbox, index: next })}
          onClose={() => setLightbox(null)}
          onDownload={(next) => {
            const attachment = lightbox.attachments[next];
            if (attachment) void downloadAttachment(lightbox.messageId, attachment);
          }}
        />
      )}

      <ChatVideoModal
        open={videoModal !== null}
        src={videoModal?.attachment.url ?? ''}
        title={videoModal?.attachment.name ?? 'Video'}
        onClose={() => setVideoModal(null)}
        onDownload={
          videoModal
            ? () => void downloadAttachment(videoModal.messageId, videoModal.attachment)
            : undefined
        }
      />

      <DocumentPreviewSheet
        open={docPreview !== null}
        attachment={docPreview?.attachment ?? null}
        onClose={() => setDocPreview(null)}
        downloading={downloadingId !== null && downloadingId === docPreview?.attachment.id}
        onDownload={(attachment) => {
          if (docPreview) void downloadAttachment(docPreview.messageId, attachment);
        }}
      />

    </div>
  );
}
