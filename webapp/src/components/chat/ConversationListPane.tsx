import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Add,
  Archive,
  ArchiveSlash,
  Calendar,
  Check,
  CloseCircle,
  Message,
  MessageTick,
  More,
  SearchNormal,
  VolumeHigh,
  VolumeSlash,
} from 'iconsax-react';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { chatService } from '../../services/chatService';
import {
  BrandMark,
  ConfirmDialog,
  CoverMedia,
  Sheet,
  Skeleton,
  Spinner,
} from '../ui';
import {
  useChatMeta,
  useChats,
  useStatusGroups,
  type ChatMeta,
} from '../SocialData';
import type { Chat } from '../../models';
import type { StatusAuthorGroup } from '../../services/statusService';
import { StatusStrip } from './StatusStrip';
import { StatusComposer } from './StatusComposer';
import { StatusViewer } from './StatusViewer';
import { NewConversationSheet } from './NewConversationSheet';

type ChatFilter = 'all' | 'unread' | 'archived';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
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

export function listTimeLabel(value: Date): string {
  const now = new Date();
  const diff = now.getTime() - value.getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (
    value.getFullYear() === now.getFullYear() &&
    value.getMonth() === now.getMonth() &&
    value.getDate() === now.getDate()
  ) {
    return `${Math.floor(minutes / 60)}h`;
  }
  if (Math.floor(diff / 86400000) < 7) return WEEKDAYS[value.getDay()];
  const short = `${value.getDate()} ${MONTHS[value.getMonth()]}`;
  return value.getFullYear() === now.getFullYear() ? short : `${short} ${value.getFullYear()}`;
}

export function previewFor(meta: ChatMeta | undefined, uid: string): string {
  const last = meta?.lastMessage;
  if (!last) return 'No messages yet';
  if (last.deletedAt) return 'Message deleted';
  let body = (last.text ?? '').trim().replace(/\s+/g, ' ');
  if (!body) {
    const atts = Array.isArray(last.attachments) ? last.attachments : [];
    if (atts.length === 1) {
      const k = atts[0]?.kind;
      body = k === 'image' ? 'Photo' : k === 'video' ? 'Video' : atts[0]?.name || 'Document';
    } else if (atts.length > 1) {
      body = `${atts.length} attachments`;
    } else {
      body = 'Message';
    }
  }
  if (last.status === 'failed' && last.senderId === uid) return `Failed to send · ${body}`;
  if (last.senderId === uid) return `You: ${body}`;
  if (meta?.isDirect) return body;
  return `${meta?.senderName ?? ''}: ${body}`.trim();
}

function ConversationAvatar({
  meta,
  size = 46,
}: {
  meta: ChatMeta | undefined;
  size?: number;
}) {
  const online = meta?.isDirect === true && meta.online;
  return (
    <span
      className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-skeleton"
      style={{ width: size, height: size }}
    >
      {meta?.coverUrl && meta.coverUrl.trim().length > 0 ? (
        meta.isDirect ? (
          <img src={meta.coverUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <CoverMedia url={meta.coverUrl} className="h-full w-full object-cover" />
        )
      ) : meta?.isDirect ? (
        <span className="text-[13px] font-bold text-textmuted">
          {(meta.title || '?').slice(0, 1).toUpperCase()}
        </span>
      ) : (
        <Calendar size={20} className="text-textmuted" />
      )}
      {online && (
        <span
          className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-surface bg-success"
          aria-label="Online"
          title="Online"
        />
      )}
    </span>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex h-8 shrink-0 items-center rounded-pill px-3 text-[12px] font-semibold transition-colors duration-200 ${
        active ? 'bg-primary text-white' : 'border border-border bg-surface text-textprimary'
      }`}
    >
      {label}
    </button>
  );
}

/**
 * Left region of the messaging workspace: EventHub branding, temporary status
 * strip, compact search/filters, and the latest-activity-sorted conversation
 * list with unread counts, online dots, previews and per-row actions.
 */
export function ConversationListPane({
  uid,
  activeChatId,
  className = '',
  onOpenedChat,
}: {
  uid: string;
  activeChatId?: string;
  className?: string;
  onOpenedChat?: (chatId: string) => void;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { success, error } = useToast();
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [query, setQuery] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [viewerAuthorId, setViewerAuthorId] = useState<string | null>(null);
  const [menuChatId, setMenuChatId] = useState<string | null>(null);
  const [hideTarget, setHideTarget] = useState<Chat | null>(null);
  const [hiding, setHiding] = useState(false);

  const { data: chats, error: chatsError } = useChats(uid);
  const meta = useChatMeta(chats, uid);
  const { data: statusGroups, error: statusError } = useStatusGroups(uid);

  useEffect(() => {
    if (!uid) return;
    void chatService.markAllDelivered(uid).catch(() => undefined);
  }, [uid]);

  const allChats = useMemo(() => chats ?? [], [chats]);
  const unreadCount = allChats.filter((chat) => meta[chat.id]?.unread && !meta[chat.id]?.archived).length;
  const archivedCount = allChats.filter((chat) => meta[chat.id]?.archived).length;

  const baseChats = useMemo(() => {
    if (filter === 'archived') return allChats.filter((chat) => meta[chat.id]?.archived);
    const visible = allChats.filter((chat) => !meta[chat.id]?.archived);
    if (filter === 'unread') return visible.filter((chat) => meta[chat.id]?.unread);
    return visible;
  }, [allChats, filter, meta]);

  const needle = query.trim().toLowerCase();
  const shown =
    needle.length === 0
      ? baseChats
      : baseChats.filter((chat) => {
          const entry = meta[chat.id];
          const title = (entry?.title ?? 'Event chat').toLowerCase();
          const preview = previewFor(entry, uid).toLowerCase();
          return title.includes(needle) || preview.includes(needle);
        });

  const metaReady = allChats.length === 0 || Object.keys(meta).length > 0;
  const statusLoading = statusGroups === undefined && !statusError;
  const groups: StatusAuthorGroup[] = statusError ? [] : statusGroups ?? [];
  const menuChat = menuChatId ? allChats.find((chat) => chat.id === menuChatId) ?? null : null;
  const menuMeta = menuChat ? meta[menuChat.id] : undefined;

  function openChat(chatId: string) {
    if (activeChatId === chatId) {
      onOpenedChat?.(chatId);
      return;
    }
    navigate(`/chats/${chatId}`);
    onOpenedChat?.(chatId);
  }

  async function toggleMute(chatId: string) {
    try {
      await chatService.toggleMute(chatId, uid);
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not update mute settings.');
    }
  }

  async function toggleArchive(chat: Chat) {
    const archived = meta[chat.id]?.archived === true;
    setMenuChatId(null);
    try {
      await chatService.setArchived(chat.id, uid, !archived);
      success(archived ? 'Conversation restored.' : 'Conversation archived.');
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not archive this conversation.');
    }
  }

  async function hideConversation() {
    if (!hideTarget || hiding) return;
    setHiding(true);
    try {
      await chatService.hideConversation(hideTarget.id, uid);
      success('Conversation removed from your list. History is kept.');
      setHideTarget(null);
      if (activeChatId === hideTarget.id) navigate('/chats');
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not remove this conversation.');
    } finally {
      setHiding(false);
    }
  }

  const viewerName = user?.name ?? 'You';
  const viewerAvatarUrl = user?.avatarUrl ?? '';

  return (
    <div className={`flex h-full min-h-0 min-w-0 flex-col bg-surface ${className}`}>
      {/* Brand + title bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pb-2 pt-3">
        <Link to="/home" className="flex min-w-0 items-center gap-2" aria-label="EventHub home">
          <BrandMark size={26} />
          <span className="min-w-0">
            <span className="block text-[15px] font-extrabold leading-tight tracking-tight text-textprimary">
              EventHub
            </span>
            <span className="block text-[11px] font-semibold leading-tight text-textmuted">Messages</span>
          </span>
        </Link>
        <button
          type="button"
          aria-label="New message"
          title="New message"
          onClick={() => setNewOpen(true)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-white transition-[filter] duration-200 hover:brightness-95"
        >
          <Add size={19} />
        </button>
      </div>

      <StatusStrip
        viewerUid={uid}
        viewerName={viewerName}
        viewerAvatarUrl={viewerAvatarUrl}
        groups={groups}
        loading={statusLoading}
        onAddStatus={() => setComposerOpen(true)}
        onOpenAuthor={(authorId) => setViewerAuthorId(authorId)}
      />

      {/* Search + filters */}
      <div className="shrink-0 space-y-2 border-b border-border px-3 py-2.5">
        <div className="relative flex items-center">
          <SearchNormal size={16} className="pointer-events-none absolute left-3 text-textmuted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations"
            aria-label="Search conversations"
            className="h-9 w-full rounded-base border border-border bg-neutralbg pl-9 pr-3 text-[13px] text-textprimary placeholder:text-textmuted focus:border-primary focus:bg-surface focus:outline-none"
          />
        </div>
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
          <FilterChip label="All" active={filter === 'all'} onClick={() => setFilter('all')} />
          <FilterChip
            label={unreadCount > 0 ? `Unread (${unreadCount})` : 'Unread'}
            active={filter === 'unread'}
            onClick={() => setFilter('unread')}
          />
          <FilterChip
            label={archivedCount > 0 ? `Archived (${archivedCount})` : 'Archived'}
            active={filter === 'archived'}
            onClick={() => setFilter('archived')}
          />
        </div>
      </div>

      {/* Conversation list */}
      <div className="eh-chat-scroll min-h-0 flex-1 overflow-y-auto">
        {chatsError ? (
          <p className="px-4 py-8 text-center text-body text-textmuted">Could not load conversations.</p>
        ) : !metaReady ? (
          <div
            className="space-y-1 px-3 py-2"
            aria-busy="true"
            aria-label="Loading conversations"
          >
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="flex items-center gap-3 rounded-base px-1 py-2">
                <Skeleton radius="rounded-full" className="h-[46px] w-[46px]" />
                <span className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-32" />
                  <Skeleton className="h-3 w-44 max-w-full" />
                </span>
              </div>
            ))}
            <div className="flex items-center justify-center gap-2 py-2" role="status">
              <Spinner size={18} />
              <span className="text-caption text-textmuted">Loading conversations…</span>
            </div>
          </div>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-6 text-primary">
              {needle.length > 0 ? (
                <SearchNormal size={20} />
              ) : filter === 'unread' ? (
                <MessageTick size={20} />
              ) : filter === 'archived' ? (
                <Archive size={20} />
              ) : (
                <Message size={20} />
              )}
            </span>
            <p className="text-body font-semibold text-textprimary">
              {needle.length > 0
                ? 'No conversations match'
                : filter === 'unread'
                  ? "You're all caught up"
                  : filter === 'archived'
                    ? 'No archived conversations'
                    : 'No conversations yet'}
            </p>
            <p className="max-w-[260px] text-caption text-textmuted">
              {needle.length > 0
                ? `Nothing found for "${query.trim()}".`
                : filter === 'unread'
                  ? 'New messages will show up here.'
                  : filter === 'archived'
                    ? 'Archive a conversation to tuck it away without deleting it.'
                    : 'Start a private chat or join an event conversation.'}
            </p>
            {needle.length === 0 && filter === 'all' && (
              <button
                type="button"
                onClick={() => setNewOpen(true)}
                className="mt-1 inline-flex h-9 items-center gap-1.5 rounded-base bg-primary px-4 text-button text-white transition-[filter] duration-200 hover:brightness-95"
              >
                <Add size={16} />
                Start a chat
              </button>
            )}
          </div>
        ) : (
          <ul className="py-1" aria-label="Conversations">
            {shown.map((chat) => {
              const entry = meta[chat.id];
              const unread = entry?.unread === true;
              const unreadCountForChat = entry?.unreadCount ?? 0;
              const last = entry?.lastMessage ?? null;
              const ownMessage = last !== null && last.senderId === uid;
              const timeLabel = last ? listTimeLabel(last.timestamp) : '';
              const active = activeChatId === chat.id;
              return (
                <li key={chat.id}>
                  <div
                    className={`group flex items-center pr-1 transition-colors duration-150 ${
                      active ? 'bg-primary-6' : 'hover:bg-neutralbg'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openChat(chat.id)}
                      aria-current={active ? 'page' : undefined}
                      className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-3 text-left"
                    >
                      <ConversationAvatar meta={entry} />
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span
                            className={`min-w-0 flex-1 truncate text-[13.5px] text-textprimary ${
                              unread ? 'font-bold' : 'font-semibold'
                            }`}
                          >
                            {entry?.title ?? 'Event chat'}
                          </span>
                          {timeLabel && (
                            <span
                              className={`shrink-0 text-[11px] ${
                                unread ? 'font-bold text-primary' : 'text-textmuted'
                              }`}
                            >
                              {timeLabel}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 flex min-w-0 items-center gap-1">
                          {ownMessage && last?.status !== 'failed' && (
                            <span
                              className={`shrink-0 ${entry?.readByAll ? 'text-primary' : 'text-textmuted'}`}
                              aria-hidden="true"
                            >
                              {entry?.readByAll ? (
                                <span className="inline-flex">
                                  <Check size={12} />
                                  <Check size={12} className="-ml-1.5" />
                                </span>
                              ) : (
                                <Check size={12} />
                              )}
                            </span>
                          )}
                          <span
                            className={`min-w-0 flex-1 truncate text-[12px] ${
                              last?.status === 'failed' && ownMessage
                                ? 'font-semibold text-danger'
                                : unread
                                  ? 'font-bold text-textprimary'
                                  : 'font-normal text-textmuted'
                            }`}
                          >
                            {previewFor(entry, uid)}
                          </span>
                          {entry?.muted && (
                            <VolumeSlash size={12} className="shrink-0 text-textmuted" aria-label="Muted" />
                          )}
                          {unreadCountForChat > 0 && (
                            <span
                              className="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-pill bg-primary px-1.5 text-[10px] font-bold text-white"
                              aria-label={`${unreadCountForChat} unread message${unreadCountForChat === 1 ? '' : 's'}`}
                            >
                              {unreadCountForChat > 99 ? '99+' : unreadCountForChat}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Conversation actions for ${entry?.title ?? 'Event chat'}`}
                      title="Conversation actions"
                      onClick={() => setMenuChatId(chat.id)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-textmuted hover:bg-primary-6 hover:text-primary"
                    >
                      <More size={17} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Row action sheet */}
      <Sheet
        open={menuChat !== null}
        onClose={() => setMenuChatId(null)}
        title={menuMeta?.title ?? 'Conversation'}
      >
        {menuChat && (
          <div className="divide-y divide-border overflow-hidden rounded-base border border-border">
            {menuMeta?.isDirect && menuMeta.peerId && (
              <button
                type="button"
                onClick={() => {
                  const peerId = menuMeta.peerId;
                  setMenuChatId(null);
                  if (peerId) navigate(`/u/${peerId}`);
                }}
                className="flex w-full items-center gap-3 px-4 py-3 text-left text-body font-semibold text-textprimary hover:bg-primary-6"
              >
                <span className="text-[13px] font-bold text-primary">@</span>
                View profile
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const target = menuChat;
                setMenuChatId(null);
                void toggleMute(target.id);
              }}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-body font-semibold text-textprimary hover:bg-primary-6"
            >
              {menuMeta?.muted ? (
                <VolumeHigh size={19} className="text-primary" />
              ) : (
                <VolumeSlash size={19} className="text-primary" />
              )}
              {menuMeta?.muted ? 'Unmute notifications' : 'Mute notifications'}
            </button>
            <button
              type="button"
              onClick={() => void toggleArchive(menuChat)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-body font-semibold text-textprimary hover:bg-primary-6"
            >
              {menuMeta?.archived ? (
                <ArchiveSlash size={19} className="text-primary" />
              ) : (
                <Archive size={19} className="text-primary" />
              )}
              {menuMeta?.archived ? 'Restore from archive' : 'Archive conversation'}
            </button>
            <button
              type="button"
              onClick={() => {
                const target = menuChat;
                setMenuChatId(null);
                setHideTarget(target);
              }}
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-body font-semibold text-danger hover:bg-dangerbg/40"
            >
              <CloseCircle size={19} className="text-danger" />
              Delete conversation
            </button>
          </div>
        )}
      </Sheet>

      <ConfirmDialog
        open={hideTarget !== null}
        title="Delete conversation?"
        body="This removes the conversation from your list. Your chat history stays intact for other members and can be reopened if someone messages you again."
        confirmLabel="Delete"
        danger
        loading={hiding}
        onConfirm={() => void hideConversation()}
        onCancel={() => setHideTarget(null)}
      />

      {uid && (
        <>
          <NewConversationSheet
            open={newOpen}
            uid={uid}
            onClose={() => setNewOpen(false)}
            onStarted={(chatId) => {
              navigate(`/chats/${chatId}`);
              onOpenedChat?.(chatId);
            }}
          />
          <StatusComposer
            open={composerOpen}
            uid={uid}
            onClose={() => setComposerOpen(false)}
            onPublished={() => setViewerAuthorId(null)}
          />
          <StatusViewer
            open={viewerAuthorId !== null}
            groups={groups}
            initialAuthorId={viewerAuthorId}
            viewerUid={uid}
            onClose={() => setViewerAuthorId(null)}
            onAuthorChange={(authorId) => setViewerAuthorId(authorId)}
          />
        </>
      )}
    </div>
  );
}
