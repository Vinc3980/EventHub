import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  ArchiveSlash,
  ArrowRight2,
  CloseSquare,
  DocumentDownload,
  DocumentText,
  Flag,
  Gallery,
  Play,
  Profile2User,
  ShieldSlash,
  Trash,
  VolumeHigh,
  VolumeSlash,
} from 'iconsax-react';
import { useToast } from '../../app/ToastProvider';
import { authService } from '../../services/authService';
import { chatService, chatMemberIds } from '../../services/chatService';
import {
  attachmentTypeLabel,
  formatBytes,
  isSafeAttachmentUrl,
  triggerAttachmentDownload,
} from '../../lib/chatMedia';
import { Avatar, Button, ConfirmDialog, CoverMedia, Spinner } from '../ui';
import { EventReportDialog } from '../EventReportDialog';
import { usePresenceMap, useUserDirectory, type ChatMeta, type ThreadMessage } from '../SocialData';
import type { MessageAttachment } from '../../models';
import { DocumentPreviewSheet } from './DocumentPreviewSheet';
import { ChatImageLightbox, ChatVideoModal } from './ChatMediaViewer';

interface SharedItem {
  messageId: string;
  attachment: MessageAttachment;
}

function isMessageDeleted(item: ThreadMessage): boolean {
  return Boolean(item.message.deletedAt);
}

/**
 * Right-hand info panel for a conversation. Collapsible: the thread screen
 * toggles it. Shows direct-peer profile actions (profile link, online state,
 * block/unblock, report), group members + event link, conversation controls
 * (mute, archive, hide) and the shared media/document library.
 */
export function ChatInfoPanel({
  chatId,
  uid,
  chatRow,
  meta,
  thread,
  onClose,
  onArchivedChange,
}: {
  chatId: string;
  uid: string;
  chatRow: Record<string, unknown> | null | undefined;
  meta: ChatMeta | undefined;
  thread: ThreadMessage[];
  onClose: () => void;
  onArchivedChange?: () => void;
}) {
  const { success, error } = useToast();
  const [blocked, setBlocked] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [mutedBusy, setMutedBusy] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [muted, setMuted] = useState(meta?.muted === true);
  const [archived, setArchived] = useState(meta?.archived === true);
  const [reportOpen, setReportOpen] = useState(false);
  const [hideOpen, setHideOpen] = useState(false);
  const [hideBusy, setHideBusy] = useState(false);
  const [busyAttachmentId, setBusyAttachmentId] = useState<string | null>(null);

  const [previewDoc, setPreviewDoc] = useState<SharedItem | null>(null);
  const [lightbox, setLightbox] = useState<{ images: SharedItem[]; index: number } | null>(null);
  const [videoItem, setVideoItem] = useState<SharedItem | null>(null);

  const peerId = meta?.peerId ?? null;
  const isDirect = meta?.isDirect === true || chatRow?.type === 'direct';
  const eventId = typeof chatRow?.eventId === 'string' && chatRow.eventId !== '' ? chatRow.eventId : null;
  const organizerId = typeof chatRow?.organizerId === 'string' ? chatRow.organizerId : '';
  const createdBy = typeof chatRow?.createdBy === 'string' ? chatRow.createdBy : '';

  const memberIds = useMemo(() => chatMemberIds(chatRow), [chatRow]);
  const directory = useUserDirectory(memberIds);
  const presence = usePresenceMap(peerId ? [peerId] : []);

  useEffect(() => {
    setMuted(meta?.muted === true);
    setArchived(meta?.archived === true);
  }, [meta?.muted, meta?.archived]);

  useEffect(() => {
    let cancelled = false;
    if (!isDirect || !peerId) {
      setBlocked(false);
      return undefined;
    }
    void authService
      .hasBlocked(uid, peerId)
      .then((value) => {
        if (!cancelled) setBlocked(value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isDirect, peerId, uid]);

  const shared = useMemo(() => {
    const images: SharedItem[] = [];
    const videos: SharedItem[] = [];
    const docs: SharedItem[] = [];
    for (const item of thread) {
      if (isMessageDeleted(item)) continue;
      for (const attachment of item.message.attachments ?? []) {
        const entry = { messageId: item.message.id, attachment };
        if (attachment.kind === 'image') images.push(entry);
        else if (attachment.kind === 'video') videos.push(entry);
        else docs.push(entry);
      }
    }
    return { images, videos, docs };
  }, [thread]);

  async function toggleBlock() {
    if (!peerId || blockBusy) return;
    setBlockBusy(true);
    try {
      if (blocked) {
        await authService.unblockUser(uid, peerId);
        setBlocked(false);
        success('Account unblocked.');
      } else {
        await authService.blockUser(uid, peerId);
        setBlocked(true);
        success('Account blocked. They can no longer message you.');
      }
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not update block settings.');
    } finally {
      setBlockBusy(false);
    }
  }

  async function toggleMute() {
    if (mutedBusy) return;
    setMutedBusy(true);
    try {
      await chatService.toggleMute(chatId, uid);
      const next = !muted;
      setMuted(next);
      success(next ? 'Notifications muted.' : 'Notifications unmuted.');
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not update mute settings.');
    } finally {
      setMutedBusy(false);
    }
  }

  async function toggleArchive() {
    if (archiveBusy) return;
    setArchiveBusy(true);
    try {
      await chatService.setArchived(chatId, uid, !archived);
      const next = !archived;
      setArchived(next);
      onArchivedChange?.();
      success(next ? 'Conversation archived.' : 'Conversation restored.');
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not archive this conversation.');
    } finally {
      setArchiveBusy(false);
    }
  }

  async function hideConversation() {
    if (hideBusy) return;
    setHideBusy(true);
    try {
      await chatService.hideConversation(chatId, uid);
      success('Conversation removed from your list. History is kept.');
      setHideOpen(false);
      onClose();
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not remove this conversation.');
    } finally {
      setHideBusy(false);
    }
  }

  async function authorizedDownload(item: SharedItem) {
    if (busyAttachmentId !== null) return;
    setBusyAttachmentId(item.attachment.id);
    try {
      const authorized = await chatService.authorizeAttachment(
        item.messageId,
        item.attachment.id,
        uid,
      );
      triggerAttachmentDownload(authorized);
      success(`Downloading ${authorized.name}`);
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not download this attachment.');
    } finally {
      setBusyAttachmentId(null);
    }
  }

  const peerName = meta?.title && meta.title.trim().length > 0 ? meta.title : 'Direct message';
  const peerOnline = peerId ? presence[peerId] === true : false;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-surface">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-2.5">
        <h2 className="min-w-0 truncate text-[14px] font-bold text-textprimary">Details</h2>
        <button
          type="button"
          aria-label="Close details"
          title="Close details"
          onClick={onClose}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-textmuted transition-colors duration-200 hover:bg-primary-6 hover:text-primary"
        >
          <CloseSquare size={18} />
        </button>
      </div>

      <div className="eh-chat-scroll min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {isDirect && peerId ? (
          <section aria-label="Profile" className="flex flex-col items-center gap-1.5 pb-3 text-center">
            <span className="relative">
              <Avatar name={peerName} url={meta?.coverUrl ?? ''} size={64} />
              {peerOnline && (
                <span
                  className="absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full border-2 border-surface bg-success"
                  aria-label="Online"
                  title="Online"
                />
              )}
            </span>
            <Link
              to={`/u/${peerId}`}
              className="max-w-full truncate text-[15px] font-bold text-textprimary hover:text-primary"
            >
              {peerName}
            </Link>
            <p className="max-w-full truncate text-caption text-textmuted">
              {meta?.peerUsername ? `@${meta.peerUsername}` : 'EventHub member'}
              {' · '}
              {peerOnline ? 'Online' : 'Offline'}
            </p>
            <Link
              to={`/u/${peerId}`}
              className="mt-1 inline-flex h-8 items-center gap-1 rounded-pill bg-primary-6 px-3 text-[12px] font-semibold text-primary transition-colors duration-200 hover:bg-primary-10"
            >
              View profile
              <ArrowRight2 size={14} />
            </Link>

            <div className="mt-2 flex w-full flex-wrap items-center justify-center gap-2">
              <Button
                size="sm"
                variant={blocked ? 'outline' : 'secondary'}
                loading={blockBusy}
                icon={<ShieldSlash size={15} />}
                onClick={() => void toggleBlock()}
              >
                {blocked ? 'Unblock' : 'Block'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                icon={<Flag size={15} />}
                onClick={() => setReportOpen(true)}
              >
                Report
              </Button>
            </div>
            {blocked && (
              <p className="mt-1 rounded-md bg-warningbg px-2.5 py-1.5 text-[11px] text-warning">
                You blocked this account. They cannot send you new messages.
              </p>
            )}
          </section>
        ) : (
          <section aria-label="Conversation" className="flex flex-col gap-2 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-skeleton">
                {meta?.coverUrl ? (
                  <CoverMedia url={meta.coverUrl} className="h-full w-full object-cover" />
                ) : (
                  <Profile2User size={20} className="text-textmuted" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-bold text-textprimary">
                  {meta?.title ?? 'Event chat'}
                </p>
                <p className="text-caption text-textmuted">
                  {memberIds.length} member{memberIds.length === 1 ? '' : 's'}
                </p>
              </div>
              {eventId && (
                <Link
                  to={`/event/${eventId}`}
                  aria-label="Open event"
                  title="Open event"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-6 text-primary hover:bg-primary-10"
                >
                  <ArrowRight2 size={16} />
                </Link>
              )}
            </div>
            {eventId && (
              <Link
                to={`/event/${eventId}`}
                className="text-[12px] font-semibold text-primary hover:underline"
              >
                View event page
              </Link>
            )}

            <div className="mt-1">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-textmuted">
                Members
              </p>
              <ul className="space-y-1">
                {memberIds.map((memberId) => {
                  const brief = directory[memberId];
                  const name = brief?.name ?? 'Member';
                  const isOrganizer =
                    memberId === organizerId || memberId === createdBy;
                  return (
                    <li key={memberId} className="flex min-w-0 items-center gap-2 py-1">
                      <Avatar name={name} url={brief?.avatarUrl ?? ''} size={30} />
                      <Link
                        to={`/u/${memberId}`}
                        className="min-w-0 flex-1 truncate text-[13px] font-semibold text-textprimary hover:text-primary"
                      >
                        {name}
                        {memberId === uid ? ' (you)' : ''}
                      </Link>
                      {isOrganizer && (
                        <span className="shrink-0 rounded-pill bg-primary-6 px-2 py-0.5 text-[10px] font-bold text-primary">
                          Organizer
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        )}

        {/* Conversation controls */}
        <section aria-label="Conversation options" className="border-t border-border py-2">
          <button
            type="button"
            onClick={() => void toggleMute()}
            disabled={mutedBusy}
            className="flex w-full items-center gap-2.5 rounded-base px-2 py-2.5 text-left text-[13px] font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6 disabled:opacity-60"
          >
            {muted ? (
              <VolumeHigh size={18} className="shrink-0 text-primary" />
            ) : (
              <VolumeSlash size={18} className="shrink-0 text-primary" />
            )}
            <span className="min-w-0 flex-1">
              {muted ? 'Unmute notifications' : 'Mute notifications'}
            </span>
            {mutedBusy && <Spinner size={14} />}
          </button>
          <button
            type="button"
            onClick={() => void toggleArchive()}
            disabled={archiveBusy}
            className="flex w-full items-center gap-2.5 rounded-base px-2 py-2.5 text-left text-[13px] font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6 disabled:opacity-60"
          >
            {archived ? (
              <ArchiveSlash size={18} className="shrink-0 text-primary" />
            ) : (
              <Archive size={18} className="shrink-0 text-primary" />
            )}
            <span className="min-w-0 flex-1">
              {archived ? 'Restore from archive' : 'Archive conversation'}
            </span>
            {archiveBusy && <Spinner size={14} />}
          </button>
          <button
            type="button"
            onClick={() => setHideOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-base px-2 py-2.5 text-left text-[13px] font-semibold text-danger transition-colors duration-200 hover:bg-dangerbg/40"
          >
            <Trash size={18} className="shrink-0 text-danger" />
            <span className="min-w-0 flex-1">Delete conversation</span>
          </button>
        </section>

        {/* Shared media and documents */}
        <section aria-label="Shared media and documents" className="border-t border-border pt-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-textmuted">
              Media &amp; documents
            </h3>
            <span className="text-[11px] text-textmuted">
              {shared.images.length + shared.videos.length + shared.docs.length} shared
            </span>
          </div>

          {shared.images.length + shared.videos.length + shared.docs.length === 0 ? (
            <p className="rounded-base bg-neutralbg px-3 py-4 text-center text-caption text-textmuted">
              Photos, videos and documents shared in this chat will appear here.
            </p>
          ) : (
            <div className="space-y-3">
              {shared.images.length > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-textmuted">
                    <Gallery size={13} /> Photos
                  </p>
                  <div className="grid grid-cols-3 gap-1">
                    {shared.images.map((item, index) => (
                      <button
                        key={item.attachment.id || `${item.messageId}-${index}`}
                        type="button"
                        aria-label={`View ${item.attachment.name}`}
                        onClick={() => setLightbox({ images: shared.images, index })}
                        className="relative block aspect-square min-w-0 overflow-hidden rounded-md border border-border bg-neutralbg"
                      >
                        {isSafeAttachmentUrl(item.attachment.url) ? (
                          <img
                            src={item.attachment.url}
                            alt={item.attachment.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center text-[10px] text-textmuted">
                            Unavailable
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {shared.videos.length > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-textmuted">
                    <Play size={13} /> Videos
                  </p>
                  <div className="space-y-1">
                    {shared.videos.map((item, index) => (
                      <button
                        key={item.attachment.id || `${item.messageId}-v-${index}`}
                        type="button"
                        onClick={() => setVideoItem(item)}
                        className="flex w-full min-w-0 items-center gap-2 rounded-base border border-border bg-neutralbg px-2.5 py-2 text-left transition-colors duration-200 hover:border-primary"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-6 text-primary">
                          <Play size={15} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12px] font-semibold text-textprimary">
                            {item.attachment.name}
                          </span>
                          <span className="block text-[11px] text-textmuted">
                            {formatBytes(item.attachment.size)}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {shared.docs.length > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-textmuted">
                    <DocumentText size={13} /> Documents
                  </p>
                  <div className="space-y-1">
                    {shared.docs.map((item, index) => (
                      <div
                        key={item.attachment.id || `${item.messageId}-d-${index}`}
                        className="flex min-w-0 items-center gap-2 rounded-base border border-border bg-neutralbg px-2.5 py-2"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-6 text-primary">
                          <DocumentText size={16} />
                        </span>
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(item)}
                          className="min-w-0 flex-1 text-left"
                          aria-label={`Preview ${item.attachment.name}`}
                        >
                          <span className="block truncate text-[12px] font-semibold text-textprimary">
                            {item.attachment.name}
                          </span>
                          <span className="block truncate text-[11px] text-textmuted">
                            {attachmentTypeLabel(item.attachment)} · {formatBytes(item.attachment.size)}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void authorizedDownload(item)}
                          aria-label={`Download ${item.attachment.name}`}
                          title="Download document"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-textmuted transition-colors duration-200 hover:bg-primary-6 hover:text-primary"
                        >
                          {busyAttachmentId === item.attachment.id ? (
                            <Spinner size={14} />
                          ) : (
                            <DocumentDownload size={16} />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <EventReportDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        targetType={isDirect && peerId ? 'user' : 'conversation'}
        targetId={isDirect && peerId ? peerId : chatId}
      />

      <ConfirmDialog
        open={hideOpen}
        title="Delete conversation?"
        body="This removes the conversation from your list. Your chat history stays intact for other members and can be reopened if someone messages you again."
        confirmLabel="Delete"
        danger
        loading={hideBusy}
        onConfirm={() => void hideConversation()}
        onCancel={() => setHideOpen(false)}
      />

      <DocumentPreviewSheet
        open={previewDoc !== null}
        attachment={previewDoc?.attachment ?? null}
        onClose={() => setPreviewDoc(null)}
        downloading={busyAttachmentId !== null && busyAttachmentId === previewDoc?.attachment.id}
        onDownload={(attachment) => {
          if (previewDoc) void authorizedDownload({ ...previewDoc, attachment });
        }}
      />

      {lightbox && (
        <ChatImageLightbox
          images={lightbox.images.map((entry) => entry.attachment.url)}
          names={lightbox.images.map((entry) => entry.attachment.name)}
          index={lightbox.index}
          onIndexChange={(next) => setLightbox({ ...lightbox, index: next })}
          onClose={() => setLightbox(null)}
          onDownload={(next) => {
            const entry = lightbox.images[next];
            if (entry) void authorizedDownload(entry);
          }}
        />
      )}

      <ChatVideoModal
        open={videoItem !== null}
        src={videoItem?.attachment.url ?? ''}
        title={videoItem?.attachment.name ?? 'Video'}
        onClose={() => setVideoItem(null)}
        onDownload={videoItem ? () => void authorizedDownload(videoItem) : undefined}
      />
    </div>
  );
}
