import { useEffect, useRef, useState } from 'react';
import { Add, CloseCircle, Gallery, VideoPlay } from 'iconsax-react';
import { useToast } from '../../app/ToastProvider';
import { Button, Sheet, Spinner } from '../ui';
import { statusService, STATUS_CONFIG } from '../../services/statusService';
import {
  CHAT_ATTACHMENT_LIMITS,
  classifyChatAttachment,
  ChatAttachmentError,
  formatBytes,
  readChatAttachmentWithProgress,
  validateChatAttachment,
} from '../../lib/chatMedia';
import type { MessageAttachment, StatusVisibility } from '../../models';

const STATUS_MEDIA_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm';

export function StatusComposer({
  open,
  uid,
  onClose,
  onPublished,
}: {
  open: boolean;
  uid: string;
  onClose: () => void;
  onPublished?: (statusId: string) => void;
}) {
  const { success, error } = useToast();
  const [text, setText] = useState('');
  const [visibility, setVisibility] = useState<StatusVisibility>('public');
  const [media, setMedia] = useState<MessageAttachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [publishing, setPublishing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setText('');
      setVisibility('public');
      setMedia(null);
      setUploading(false);
      setProgress(0);
      setPublishing(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }, [open]);

  async function pickMedia(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    try {
      const classified = classifyChatAttachment({ name: file.name, type: file.type, size: file.size });
      if (classified.kind === 'document') {
        throw new ChatAttachmentError('unsupported', 'Statuses support photos and videos only.');
      }
      validateChatAttachment(file, CHAT_ATTACHMENT_LIMITS);
      setUploading(true);
      setProgress(0);
      const attachment = await readChatAttachmentWithProgress(file, setProgress, CHAT_ATTACHMENT_LIMITS);
      setMedia(attachment);
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not add this media.');
    } finally {
      setUploading(false);
      setProgress(0);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function publish() {
    if (publishing || uploading || !uid) return;
    if (text.trim().length === 0 && media === null) {
      error('Add text, a photo or a video to your status.');
      return;
    }
    setPublishing(true);
    try {
      const statusId = await statusService.publishStatus(uid, {
        text: text.trim(),
        mediaUrl: media?.url ?? '',
        mediaKind: media ? (media.kind === 'video' ? 'video' : 'image') : '',
        mediaMime: media?.mime ?? '',
        mediaName: media?.name ?? '',
        mediaSize: media?.size ?? 0,
        visibility,
      });
      success('Status published · visible for 24 hours');
      onPublished?.(statusId);
      onClose();
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not publish your status.');
    } finally {
      setPublishing(false);
    }
  }

  const remaining = STATUS_CONFIG.maxTextLength - text.length;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add status"
      variant="center"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={publishing}>
            Cancel
          </Button>
          <Button
            onClick={() => void publish()}
            loading={publishing}
            disabled={uploading || (text.trim().length === 0 && media === null)}
          >
            Post status
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div>
          <label htmlFor="status-text" className="mb-1.5 block text-caption font-semibold text-textprimary">
            What&apos;s happening?
          </label>
          <textarea
            id="status-text"
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, STATUS_CONFIG.maxTextLength))}
            placeholder="Share a moment that disappears after 24 hours…"
            rows={3}
            className="w-full resize-none rounded-base border border-border bg-surface px-3.5 py-2.5 text-body text-textprimary placeholder:text-textmuted focus:border-primary focus:outline-none"
          />
          <div className="mt-1 flex items-center justify-between text-[11px] text-textmuted">
            <span>Text, photo or short video · disappears after 24 hours</span>
            <span className={remaining < 40 ? 'font-semibold text-danger' : ''}>{remaining}</span>
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-caption font-semibold text-textprimary">Photo or video</span>
          <input
            ref={inputRef}
            type="file"
            accept={STATUS_MEDIA_ACCEPT}
            className="hidden"
            aria-label="Status photo or video"
            onChange={(e) => void pickMedia(e.target.files)}
          />
          {media ? (
            <div className="relative overflow-hidden rounded-base border border-border bg-black/5">
              {media.kind === 'image' ? (
                <img src={media.url} alt={media.name} className="max-h-56 w-full object-contain" />
              ) : (
                <video src={media.url} controls muted playsInline preload="metadata" className="max-h-56 w-full bg-black" />
              )}
              <div className="flex items-center justify-between gap-2 border-t border-border bg-surface px-3 py-2">
                <span className="flex min-w-0 items-center gap-1.5 text-caption text-textmuted">
                  {media.kind === 'video' ? <VideoPlay size={15} className="shrink-0" /> : <Gallery size={15} className="shrink-0" />}
                  <span className="truncate">{media.name}</span>
                  <span className="shrink-0">· {formatBytes(media.size)}</span>
                </span>
                <button
                  type="button"
                  aria-label="Remove media"
                  onClick={() => setMedia(null)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-textmuted hover:bg-dangerbg hover:text-danger"
                >
                  <CloseCircle size={18} />
                </button>
              </div>
            </div>
          ) : uploading ? (
            <div className="flex flex-col items-center gap-2 rounded-base border border-border bg-neutralbg px-4 py-5" role="status" aria-label="Uploading status media">
              <Spinner size={26} />
              <span className="text-caption text-textmuted">Preparing media… {progress}%</span>
              <span className="h-1.5 w-full max-w-[240px] overflow-hidden rounded-pill bg-border">
                <span className="block h-full rounded-pill bg-primary transition-[width] duration-150" style={{ width: `${progress}%` }} />
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-base border border-dashed border-border bg-neutralbg px-4 py-4 text-body font-semibold text-textprimary transition-colors duration-200 hover:border-primary hover:text-primary"
            >
              <Add size={18} />
              Add photo or video
            </button>
          )}
        </div>

        <div>
          <label htmlFor="status-visibility" className="mb-1.5 block text-caption font-semibold text-textprimary">
            Who can see this?
          </label>
          <select
            id="status-visibility"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as StatusVisibility)}
            className="h-11 w-full rounded-base border border-border bg-surface px-3 text-body text-textprimary focus:border-primary focus:outline-none"
          >
            <option value="public">Public — anyone on EventHub</option>
            <option value="followers">Followers — people who follow you</option>
            <option value="contacts">Contacts — people you share a chat with</option>
          </select>
        </div>
      </div>
    </Sheet>
  );
}
