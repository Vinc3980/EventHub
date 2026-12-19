import { useState } from 'react';
import {
  DocumentDownload,
  DocumentText,
  Eye,
  Maximize2,
  Play,
} from 'iconsax-react';
import { useToast } from '../../app/ToastProvider';
import { chatService } from '../../services/chatService';
import {
  attachmentTypeLabel,
  fileExtension,
  formatBytes,
  isSafeAttachmentUrl,
  triggerAttachmentDownload,
} from '../../lib/chatMedia';
import { Spinner } from '../ui';
import type { MessageAttachment } from '../../models';

function DocumentIcon({ name }: { name: string }) {
  const ext = fileExtension(name);
  if (ext === 'pdf') return <DocumentText size={22} />;
  if (ext === 'doc' || ext === 'docx') return <DocumentText size={22} />;
  if (ext === 'xls' || ext === 'xlsx' || ext === 'csv') return <DocumentText size={22} />;
  return <DocumentText size={22} />;
}

/**
 * In-bubble attachment renderer. Downloads always re-authorize through
 * `chatService.authorizeAttachment` so private attachments are never exposed
 * to a non-member. Uploaded documents are rendered as inert metadata cards and
 * never executed or embedded as HTML.
 */
export function AttachmentView({
  messageId,
  attachments,
  isMe,
  viewerId,
  onOpenImage,
  onOpenVideo,
  onPreviewDocument,
}: {
  messageId: string;
  attachments: MessageAttachment[];
  isMe: boolean;
  viewerId: string;
  onOpenImage: (images: MessageAttachment[], index: number) => void;
  onOpenVideo: (attachment: MessageAttachment) => void;
  onPreviewDocument: (attachment: MessageAttachment) => void;
}) {
  const { success, error } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  if (attachments.length === 0) return null;
  const images = attachments.filter((att) => att.kind === 'image');
  const videos = attachments.filter((att) => att.kind === 'video');
  const docs = attachments.filter((att) => att.kind === 'document');

  async function download(att: MessageAttachment) {
    if (busyId !== null) return;
    setBusyId(att.id);
    try {
      const authorized = await chatService.authorizeAttachment(messageId, att.id, viewerId);
      triggerAttachmentDownload(authorized);
      success(`Downloading ${authorized.name}`);
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not download this attachment.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="eh-msg-attachments flex min-w-0 flex-col gap-2">
      {images.length > 0 && (
        <div
          className={`grid gap-1 overflow-hidden rounded-md ${
            images.length === 1 ? 'grid-cols-1' : images.length === 2 ? 'grid-cols-2' : 'grid-cols-2'
          }`}
        >
          {images.map((att, index) => {
            const safeUrl = isSafeAttachmentUrl(att.url);
            return (
              <button
                key={att.id || att.url}
                type="button"
                disabled={!safeUrl}
                onClick={() => onOpenImage(images, index)}
                aria-label={`Open ${att.name}`}
                className="group/img relative block min-w-0 overflow-hidden rounded-md border border-black/10 bg-black/5 text-left"
              >
                {safeUrl ? (
                  <img
                    src={att.url}
                    alt={att.name}
                    loading="lazy"
                    className={`block w-full object-cover ${images.length === 1 ? 'max-h-[300px]' : 'h-[132px]'}`}
                  />
                ) : (
                  <span className={`flex items-center justify-center text-caption ${isMe ? 'text-white/80' : 'text-textmuted'} ${images.length === 1 ? 'h-32' : 'h-[132px]'}`}>
                    Image unavailable
                  </span>
                )}
                <span className="pointer-events-none absolute bottom-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white opacity-0 transition-opacity duration-200 group-hover/img:opacity-100 group-focus-visible/img:opacity-100">
                  <Eye size={15} />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {videos.map((att) => {
        const safeUrl = isSafeAttachmentUrl(att.url);
        return (
          <div
            key={att.id || att.url}
            className="min-w-0 overflow-hidden rounded-md border border-black/10 bg-black/10"
          >
            {safeUrl ? (
              <video
                src={att.url}
                controls
                playsInline
                preload="metadata"
                aria-label={`Video ${att.name}`}
                className="block max-h-[300px] w-full bg-black"
              />
            ) : (
              <div className="flex h-32 items-center justify-center px-3 text-caption text-textmuted">
                Video unavailable
              </div>
            )}
            <div
              className={`flex min-w-0 items-center justify-between gap-2 px-2.5 py-1.5 ${
                isMe ? 'text-white' : 'text-textprimary'
              }`}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <Play size={13} className="shrink-0" />
                <span className="truncate text-caption font-semibold">{att.name}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => onOpenVideo(att)}
                  aria-label={`Open larger video ${att.name}`}
                  title="Open larger"
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors duration-200 ${
                    isMe ? 'hover:bg-white/15' : 'hover:bg-primary-6'
                  }`}
                >
                  <Maximize2 size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => void download(att)}
                  aria-label={`Download ${att.name}`}
                  title="Download video"
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors duration-200 ${
                    isMe ? 'hover:bg-white/15' : 'hover:bg-primary-6'
                  }`}
                >
                  {busyId === att.id ? (
                    <Spinner size={14} className={isMe ? 'text-white' : ''} />
                  ) : (
                    <DocumentDownload size={15} />
                  )}
                </button>
              </span>
            </div>
          </div>
        );
      })}

      {docs.map((att) => (
        <div
          key={att.id || att.url}
          className={`flex min-w-0 items-center gap-2.5 rounded-md border px-2.5 py-2 ${
            isMe ? 'border-white/25 bg-white/10' : 'border-border bg-neutralbg'
          }`}
        >
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${
              isMe ? 'bg-white/15 text-white' : 'bg-primary-6 text-primary'
            }`}
          >
            <DocumentIcon name={att.name} />
          </span>
          <span className="min-w-0 flex-1">
            <span
              className={`block truncate text-[13px] font-semibold ${
                isMe ? 'text-white' : 'text-textprimary'
              }`}
            >
              {att.name}
            </span>
            <span
              className={`block truncate text-[11px] ${
                isMe ? 'text-white/70' : 'text-textmuted'
              }`}
            >
              {attachmentTypeLabel(att)} · {formatBytes(att.size)}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => onPreviewDocument(att)}
              aria-label={`Preview ${att.name}`}
              title="Preview document"
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors duration-200 ${
                isMe ? 'text-white hover:bg-white/15' : 'text-textprimary hover:bg-primary-6'
              }`}
            >
              <Eye size={17} />
            </button>
            <button
              type="button"
              onClick={() => void download(att)}
              aria-label={`Download ${att.name}`}
              title="Download document"
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors duration-200 ${
                isMe ? 'text-white hover:bg-white/15' : 'text-textprimary hover:bg-primary-6'
              }`}
            >
              {busyId === att.id ? (
                <Spinner size={15} className={isMe ? 'text-white' : ''} />
              ) : (
                <DocumentDownload size={17} />
              )}
            </button>
          </span>
        </div>
      ))}

    </div>
  );
}
