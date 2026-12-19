import { useEffect, useRef } from 'react';
import { Check, Clock, Flag, More, Warning2 } from 'iconsax-react';
import type { MessageAttachment, MessageStatus } from '../../models';
import type { ThreadMessage } from '../SocialData';
import { statusLabelFor } from '../../lib/chatDelivery';
import { AttachmentView } from './AttachmentView';

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function Ticks({ status }: { status: MessageStatus }) {
  if (status === 'failed') {
    return <Warning2 size={13} className="text-danger" aria-hidden="true" />;
  }
  if (status === 'sending') {
    return <Clock size={12} className="text-textmuted" aria-hidden="true" />;
  }
  if (status === 'sent') {
    return <Check size={13} className="text-textmuted" aria-hidden="true" />;
  }
  const color = status === 'read' ? 'text-primary' : 'text-textmuted';
  return (
    <span className={`inline-flex items-center ${color}`} aria-hidden="true">
      <Check size={13} />
      <Check size={13} className="-ml-1.5" />
    </span>
  );
}

function SenderAvatar({ avatarUrl, name }: { avatarUrl: string; name: string }) {
  const initial = name === '' ? '?' : name.charAt(0).toUpperCase();
  return (
    <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-skeleton">
      {avatarUrl.trim().length > 0 ? (
        <img
          src={avatarUrl}
          alt=""
          className="h-full w-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      ) : (
        <span className="text-[11px] font-bold text-textprimary">{initial}</span>
      )}
    </span>
  );
}

export function clockLabel(value: Date): string {
  const hours = String(value.getHours()).padStart(2, '0');
  const minutes = String(value.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export const CHAT_GROUP_WINDOW_MS = 120_000;

export function MessageBubble({
  item,
  isMe,
  senderName,
  senderAvatarUrl,
  status,
  showSender,
  showTime,
  showAvatar,
  groupedPrev,
  viewerId,
  onOpenMenu,
  onOpenImage,
  onOpenVideo,
  onPreviewDocument,
  onRetry,
}: {
  item: ThreadMessage;
  isMe: boolean;
  senderName: string;
  senderAvatarUrl: string;
  status: MessageStatus;
  showSender: boolean;
  showTime: boolean;
  showAvatar: boolean;
  groupedPrev: boolean;
  viewerId: string;
  onOpenMenu: () => void;
  onOpenImage: (messageId: string, images: MessageAttachment[], index: number) => void;
  onOpenVideo: (messageId: string, attachment: MessageAttachment) => void;
  onPreviewDocument: (messageId: string, attachment: MessageAttachment) => void;
  onRetry?: () => void;
}) {
  const { message, pinned } = item;
  const longPressRef = useRef<number | null>(null);

  const clearLongPress = () => {
    if (longPressRef.current !== null) {
      window.clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  };
  useEffect(() => clearLongPress, []);

  const deleted = Boolean(message.deletedAt);
  const attachments = deleted ? [] : message.attachments ?? [];
  const text = deleted ? '' : message.text ?? '';
  const hasText = text.trim().length > 0;
  const radiusClass = isMe
    ? 'rounded-[16px] rounded-br-[4px]'
    : 'rounded-[16px] rounded-bl-[4px]';
  const paddingBottom = showTime ? 10 : groupedPrev ? 3 : 8;

  return (
    <div
      className="eh-msg-row group relative select-text"
      style={{ paddingBottom }}
      onContextMenu={(e) => {
        if (deleted) return;
        e.preventDefault();
        onOpenMenu();
      }}
      onPointerDown={(e) => {
        if (deleted || e.pointerType === 'mouse') return;
        longPressRef.current = window.setTimeout(() => {
          longPressRef.current = null;
          onOpenMenu();
        }, 550);
      }}
      onPointerUp={clearLongPress}
      onPointerMove={clearLongPress}
      onPointerCancel={clearLongPress}
      onPointerLeave={clearLongPress}
      data-message-id={message.id}
      data-message-status={isMe ? status : undefined}
    >
      <div className={`flex min-w-0 items-start gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}>
        {!isMe && (
          <span className="mt-1 h-7 w-7 shrink-0">
            {showAvatar && <SenderAvatar avatarUrl={senderAvatarUrl} name={senderName} />}
          </span>
        )}

        <div
          className={`flex min-w-0 flex-col ${isMe ? 'items-end' : 'items-start'}`}
          style={{ maxWidth: 'min(84%, 44rem)' }}
        >
          {showSender && (
            <div className="max-w-full truncate pb-[3px] text-[11px] font-bold text-primary">
              {senderName}
            </div>
          )}

          <div className={`flex min-w-0 max-w-full items-end gap-1 ${isMe ? 'flex-row' : 'flex-row-reverse'}`}>
            {!deleted && (
              <button
                type="button"
                aria-label="Message actions"
                title="Message actions"
                onClick={onOpenMenu}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-textmuted opacity-100 transition-colors duration-200 hover:bg-primary-6 hover:text-primary focus-visible:opacity-100 tablet:opacity-0 tablet:group-hover:opacity-100 tablet:group-focus-within:opacity-100"
              >
                <More size={16} />
              </button>
            )}

            <div
              className={`eh-msg-bubble min-w-0 border px-[13px] py-[9px] text-left ${
                isMe
                  ? 'border-primary bg-primary text-white'
                  : 'border-border bg-surface text-textprimary'
              } ${message.status === 'failed' ? 'border-danger' : ''} ${radiusClass}`}
            >
              {message.forwardedFromName && !deleted && (
                <p
                  className={`mb-1 flex items-center gap-1 text-[11px] font-semibold ${
                    isMe ? 'text-white/75' : 'text-textmuted'
                  }`}
                >
                  <span aria-hidden="true">↪</span>
                  Forwarded from {message.forwardedFromName}
                </p>
              )}

              {item.replyToMessageId !== undefined && !deleted && (
                <div
                  className={`mb-1.5 w-full min-w-0 rounded-sm border-l-[3px] px-2 py-1.5 ${
                    isMe ? 'border-white/70 bg-white/[0.16]' : 'border-primary bg-neutralbg'
                  }`}
                >
                  <p
                    className={`eh-msg-text line-clamp-2 text-[12px] leading-[1.35] ${
                      isMe ? 'text-white/75' : 'text-textmuted'
                    }`}
                  >
                    {item.replyToPreview ?? 'Replied message'}
                  </p>
                </div>
              )}

              {attachments.length > 0 && (
                <div className={hasText ? 'mb-2 min-w-0' : 'min-w-0'}>
                  <AttachmentView
                    messageId={message.id}
                    attachments={attachments}
                    isMe={isMe}
                    viewerId={viewerId}
                    onOpenImage={(images, index) => onOpenImage(message.id, images, index)}
                    onOpenVideo={(attachment) => onOpenVideo(message.id, attachment)}
                    onPreviewDocument={(attachment) => onPreviewDocument(message.id, attachment)}
                  />
                </div>
              )}

              {deleted ? (
                <p
                  className={`eh-msg-text text-[14px] italic ${
                    isMe ? 'text-white/80' : 'text-textmuted'
                  }`}
                >
                  This message was deleted.
                </p>
              ) : (
                hasText && <p className="eh-msg-text text-[14px]">{text}</p>
              )}

              {message.editedAt && !deleted && (
                <span
                  className={`mt-1 block text-[10px] ${isMe ? 'text-white/70' : 'text-textmuted'}`}
                >
                  edited
                </span>
              )}
              {pinned && (
                <span className="mt-1 flex items-center gap-1">
                  <Flag size={11} className={isMe ? 'text-white' : 'text-accent'} />
                  <span className={`text-[10px] font-semibold ${isMe ? 'text-white/80' : 'text-textmuted'}`}>
                    Pinned
                  </span>
                </span>
              )}
            </div>
          </div>

          <div
            className={`mt-[3px] flex min-w-0 items-center gap-1 ${
              isMe ? 'justify-end pr-1' : 'justify-start'
            }`}
          >
            {isMe && (
              <>
                <Ticks status={status} />
                <span
                  className={`text-[10px] leading-none ${
                    status === 'failed' ? 'font-semibold text-danger' : 'text-textmuted'
                  }`}
                >
                  {status === 'failed' ? statusLabelFor(status) : showTime ? clockLabel(message.timestamp) : ''}
                </span>
              </>
            )}
            {!isMe && showTime && (
              <span className="text-[10px] leading-none text-textmuted">
                {clockLabel(message.timestamp)}
              </span>
            )}
            {isMe && status === 'failed' && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="rounded-pill border border-danger/40 px-2 py-[2px] text-[10px] font-bold text-danger transition-colors duration-200 hover:bg-dangerbg"
              >
                Retry
              </button>
            )}
            {isMe && (
              <span className="sr-only" data-status-label>
                {statusLabelFor(status)}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export { sameDay };
