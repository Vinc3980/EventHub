import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft2, ArrowRight2, CloseSquare, Trash } from 'iconsax-react';
import { useToast } from '../../app/ToastProvider';
import { Avatar, ConfirmDialog } from '../ui';
import { statusService, type StatusAuthorGroup } from '../../services/statusService';
import { useNow } from '../../hooks/useNow';
import { useFocusTrap } from '../../hooks/useFocusTrap';

function relativeAge(value: Date, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - value.getTime()) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

function expiryLabel(expiresAt: Date, now: Date): string {
  const remaining = expiresAt.getTime() - now.getTime();
  if (remaining <= 0) return 'Expired';
  const minutes = Math.ceil(remaining / 60_000);
  if (minutes < 60) return `Expires in ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `Expires in ${hours}h` : `Expires in ${hours}h ${rest}m`;
}

const VISIBILITY_LABEL: Record<string, string> = {
  public: 'Public',
  followers: 'Followers',
  contacts: 'Contacts',
};

/**
 * Full-screen temporary status viewer with progress bars, next/previous
 * navigation, auto-advance for photos/text, expiry info and owner controls
 * (viewer list + delete).
 */
export function StatusViewer({
  open,
  groups,
  initialAuthorId,
  viewerUid,
  onClose,
  onAuthorChange,
}: {
  open: boolean;
  groups: StatusAuthorGroup[];
  initialAuthorId: string | null;
  viewerUid: string;
  onClose: () => void;
  onAuthorChange?: (authorId: string) => void;
}) {
  const { success, error } = useToast();
  const now = useNow(30_000);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(dialogRef, { active: open, initialFocusRef: closeRef });

  const [statusIndex, setStatusIndex] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [viewers, setViewers] = useState<Array<{ uid: string; name: string; avatarUrl: string }>>([]);

  const authorIndex = useMemo(() => {
    const found = groups.findIndex((group) => group.authorId === initialAuthorId);
    return found >= 0 ? found : 0;
  }, [groups, initialAuthorId]);

  const group = groups[authorIndex];
  const statuses = group?.statuses ?? [];
  const safeStatusIndex = statuses.length === 0 ? 0 : Math.min(statusIndex, statuses.length - 1);
  const status = statuses[safeStatusIndex];
  const isOwn = Boolean(status && status.authorId === viewerUid);

  useEffect(() => {
    if (open) setStatusIndex(0);
  }, [open, initialAuthorId]);

  useEffect(() => {
    if (!open || groups.length === 0) return;
    if (!group || statuses.length === 0) onClose();
  }, [open, groups.length, group, statuses.length, onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  const goNext = useCallback(() => {
    if (!group) {
      onClose();
      return;
    }
    if (safeStatusIndex + 1 < statuses.length) {
      setStatusIndex(safeStatusIndex + 1);
      return;
    }
    if (groups.length <= 1) {
      onClose();
      return;
    }
    const nextAuthor = groups[(authorIndex + 1) % groups.length];
    if (!onAuthorChange || nextAuthor.authorId === initialAuthorId) {
      onClose();
      return;
    }
    setStatusIndex(0);
    onAuthorChange(nextAuthor.authorId);
  }, [group, safeStatusIndex, statuses.length, groups, authorIndex, initialAuthorId, onClose, onAuthorChange]);

  const goPrev = useCallback(() => {
    if (safeStatusIndex > 0) {
      setStatusIndex(safeStatusIndex - 1);
      return;
    }
    if (onAuthorChange && groups.length > 1) {
      const prevAuthor = groups[(authorIndex - 1 + groups.length) % groups.length];
      if (prevAuthor.authorId !== initialAuthorId) {
        onAuthorChange(prevAuthor.authorId);
      }
    }
  }, [safeStatusIndex, onAuthorChange, groups, authorIndex, initialAuthorId]);

  // Mark the visible status viewed (never for own statuses).
  useEffect(() => {
    if (!open || !status || status.authorId === viewerUid) return;
    void statusService.markViewed(status.id, viewerUid).catch(() => undefined);
  }, [open, status, viewerUid]);

  // Auto-advance images/text after 5s; videos advance when they end.
  useEffect(() => {
    if (!open || !status || status.mediaKind === 'video') return undefined;
    const timer = window.setTimeout(() => goNext(), 5000);
    return () => window.clearTimeout(timer);
  }, [open, status, goNext]);

  // Owner viewer list for the active status.
  useEffect(() => {
    let cancelled = false;
    if (!open || !status || status.authorId !== viewerUid) {
      setViewers([]);
      return undefined;
    }
    void statusService
      .viewersForStatus(status.id, viewerUid)
      .then((list) => {
        if (!cancelled) setViewers(list.map(({ uid, name, avatarUrl }) => ({ uid, name, avatarUrl })));
      })
      .catch(() => {
        if (!cancelled) setViewers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, status, viewerUid]);

  async function removeStatus() {
    if (!status || deleting) return;
    setDeleting(true);
    try {
      await statusService.deleteStatus(status.id, viewerUid);
      setConfirmDelete(false);
      success('Status deleted.');
      if (statuses.length <= 1 && groups.length <= 1) onClose();
      else setStatusIndex((value) => Math.max(0, Math.min(value, statuses.length - 2)));
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'Could not delete status.');
    } finally {
      setDeleting(false);
    }
  }

  if (!open || !group || !status) return null;

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Status from ${group.name}`}
      className="motion-overlay-fade fixed inset-0 z-[90] flex items-center justify-center bg-black/95"
    >
      <div className="relative flex h-full w-full flex-col tablet:h-[min(92dvh,820px)] tablet:max-w-[460px] tablet:rounded-lg tablet:bg-black">
        {/* Progress bars */}
        <div className="absolute inset-x-0 top-0 z-20 flex gap-1 px-2 pt-2">
          {statuses.map((entry, index) => (
            <span key={entry.id} className="h-[3px] flex-1 overflow-hidden rounded-pill bg-white/25">
              <span
                className={`block h-full rounded-pill bg-white ${
                  index < safeStatusIndex ? 'w-full' : index === safeStatusIndex ? 'eh-status-progress' : 'w-0'
                }`}
                key={`${entry.id}-${index === safeStatusIndex ? safeStatusIndex : 'idle'}`}
                style={
                  index === safeStatusIndex && entry.mediaKind !== 'video'
                    ? { animation: 'eh-status-progress 5s linear forwards' }
                    : undefined
                }
              />
            </span>
          ))}
        </div>

        {/* Header */}
        <div className="relative z-20 flex items-center gap-2.5 bg-gradient-to-b from-black/60 to-transparent px-3 pb-6 pt-6">
          <Avatar name={group.name} url={group.avatarUrl} size={36} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold text-white">{group.name}</p>
            <p className="truncate text-[11px] text-white/75">
              {relativeAge(status.createdAt, now)} · {expiryLabel(status.expiresAt, now)}
              {isOwn ? ` · ${VISIBILITY_LABEL[status.visibility] ?? status.visibility}` : ''}
            </p>
          </div>
          {isOwn && (
            <button
              type="button"
              aria-label="Delete status"
              title="Delete status"
              onClick={() => setConfirmDelete(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/90 transition-colors duration-200 hover:bg-white/15"
            >
              <Trash size={18} />
            </button>
          )}
          <button
            ref={closeRef}
            type="button"
            aria-label="Close status viewer"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/90 transition-colors duration-200 hover:bg-white/15"
          >
            <CloseSquare size={20} />
          </button>
        </div>

        {/* Stage */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
          {status.mediaKind === 'image' && status.mediaUrl && (
            <img
              key={status.id}
              src={status.mediaUrl}
              alt={status.text || 'Status photo'}
              className="max-h-full max-w-full object-contain"
            />
          )}
          {status.mediaKind === 'video' && status.mediaUrl && (
            <video
              key={status.id}
              src={status.mediaUrl}
              className="max-h-full max-w-full bg-black object-contain"
              controls
              playsInline
              autoPlay
              muted
              onEnded={goNext}
            />
          )}
          {status.mediaKind === '' && (
            <div
              key={status.id}
              className="eh-status-card flex h-full w-full items-center justify-center px-8 text-center"
              style={{
                backgroundImage: 'linear-gradient(160deg, var(--eh-primary), var(--eh-accent))',
              }}
            >
              <p className="eh-msg-text text-[24px] font-bold leading-snug text-white">
                {status.text}
              </p>
            </div>
          )}
          {status.mediaKind !== '' && status.text.trim().length > 0 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-5 pb-5 pt-12">
              <p className="eh-msg-text text-center text-[14px] font-semibold text-white">
                {status.text}
              </p>
            </div>
          )}

          {/* Tap zones + explicit accessible nav */}
          <button
            type="button"
            aria-label="Previous status"
            onClick={goPrev}
            disabled={safeStatusIndex === 0}
            className="group absolute inset-y-0 left-0 z-10 flex w-1/4 items-center justify-start pl-2 disabled:cursor-default"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/35 text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 group-disabled:hidden">
              <ArrowLeft2 size={20} />
            </span>
          </button>
          <button
            type="button"
            aria-label="Next status"
            onClick={goNext}
            className="group absolute inset-y-0 right-0 z-10 flex w-1/4 items-center justify-end pr-2"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/35 text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
              <ArrowRight2 size={20} />
            </span>
          </button>
        </div>

        {/* Footer: expiry + owner viewers */}
        <div className="relative z-20 bg-gradient-to-t from-black/70 to-transparent px-4 pb-4 pt-3">
          <p className="text-[11px] text-white/75">{expiryLabel(status.expiresAt, now)}</p>
          {isOwn && (
            <div className="mt-2 flex items-center gap-1.5 text-[11px] text-white/85">
              <span className="font-semibold">
                {viewers.length > 0 ? `Viewed by ${viewers.length}` : 'No views yet'}
              </span>
              {viewers.length > 0 && (
                <span className="flex -space-x-1.5">
                  {viewers.slice(0, 5).map((viewer) => (
                    <span key={viewer.uid} className="rounded-full ring-2 ring-black/60">
                      <Avatar name={viewer.name} url={viewer.avatarUrl} size={20} />
                    </span>
                  ))}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete status?"
        body="This status will be removed for everyone immediately."
        confirmLabel="Delete"
        danger
        loading={deleting}
        onConfirm={() => void removeStatus()}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>,
    document.body,
  );
}
