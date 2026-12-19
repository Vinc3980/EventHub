import type { Message, MessageStatus } from '../models';

/**
 * Honest outgoing message state: `delivered` / `read` are only shown when the
 * backend-recorded arrays confirm the recipients reached that state. Local UI
 * never optimistically promotes a message past `sent`.
 */
export function computeMessageStatus(input: {
  status: MessageStatus | string;
  recipients: string[];
  deliveredBy: string[];
  readBy: string[];
}): MessageStatus {
  const { status } = input;
  if (status === 'failed') return 'failed';
  if (status === 'sending') return 'sending';
  const recipients = input.recipients.filter((uid) => uid.length > 0);
  if (recipients.length === 0) return 'sent';
  const reads = recipients.filter((uid) => input.readBy.includes(uid));
  if (reads.length === recipients.length) return 'read';
  const delivered = recipients.filter((uid) => input.deliveredBy.includes(uid));
  if (delivered.length === recipients.length) return 'delivered';
  return 'sent';
}

export function statusLabelFor(status: MessageStatus): string {
  switch (status) {
    case 'sending':
      return 'Sending';
    case 'sent':
      return 'Sent';
    case 'delivered':
      return 'Delivered';
    case 'read':
      return 'Read';
    case 'failed':
      return 'Failed to send';
  }
}

export function replyPreviewFor(message: Pick<Message, 'text' | 'attachments' | 'deletedAt'>): string {
  if (message.deletedAt) return 'Deleted message';
  const text = (message.text ?? '').trim();
  if (text.length > 0) return text.length > 140 ? `${text.slice(0, 140)}…` : text;
  const first = message.attachments?.[0];
  if (first) {
    if (first.kind === 'image') return 'Photo';
    if (first.kind === 'video') return 'Video';
    return first.name || 'Document';
  }
  return 'Message';
}
