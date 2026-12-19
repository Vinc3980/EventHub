import { useEffect, useState } from 'react';
import { DocumentDownload, DocumentText } from 'iconsax-react';
import { Button, Sheet, Spinner } from '../ui';
import {
  attachmentTypeLabel,
  documentPreviewKind,
  formatBytes,
  readTextPreview,
} from '../../lib/chatMedia';
import type { MessageAttachment } from '../../models';

/**
 * Safe document preview sheet.
 *
 * - PDFs render in the browser's built-in viewer. Chromium blocks that viewer
 *   inside a sandboxed frame, so the iframe is intentionally unsandboxed; only
 *   validated application/pdf URLs ever reach it (see chatMedia.ts).
 * - TXT / CSV are decoded and rendered as plain text inside <pre> (never HTML).
 * - Other office formats show metadata plus a download action.
 */
export function DocumentPreviewSheet({
  open,
  attachment,
  onClose,
  onDownload,
  downloading = false,
}: {
  open: boolean;
  attachment: MessageAttachment | null;
  onClose: () => void;
  onDownload: (attachment: MessageAttachment) => void;
  downloading?: boolean;
}) {
  const [textState, setTextState] = useState<{ loading: boolean; text: string; error: string }>({
    loading: false,
    text: '',
    error: '',
  });

  const kind = attachment ? documentPreviewKind(attachment) : 'none';
  const url = attachment?.url ?? '';

  useEffect(() => {
    let cancelled = false;
    if (!open || !attachment || kind !== 'text') {
      setTextState({ loading: false, text: '', error: '' });
      return undefined;
    }
    setTextState({ loading: true, text: '', error: '' });
    void readTextPreview(url)
      .then((text) => {
        if (!cancelled) setTextState({ loading: false, text, error: '' });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setTextState({
            loading: false,
            text: '',
            error: err instanceof Error ? err.message : 'Preview unavailable.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, attachment, kind, url]);

  if (!attachment) return null;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={attachment.name}
      wide
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button
            icon={<DocumentDownload size={17} />}
            loading={downloading}
            onClick={() => onDownload(attachment)}
          >
            Download
          </Button>
        </>
      }
    >
      <div className="mb-3 flex items-center gap-2 text-caption text-textmuted">
        <DocumentText size={16} className="shrink-0" />
        <span className="min-w-0 truncate">
          {attachmentTypeLabel(attachment)} · {formatBytes(attachment.size)}
        </span>
      </div>

      {kind === 'pdf' ? (
        <div className="overflow-hidden rounded-md border border-border bg-neutralbg">
          <iframe
            title={`Preview of ${attachment.name}`}
            src={attachment.url}
            className="h-[58vh] w-full bg-white"
          />
        </div>
      ) : kind === 'text' ? (
        textState.loading ? (
          <div
            className="flex flex-col items-center justify-center gap-3 py-10"
            role="status"
            aria-label="Loading document preview"
          >
            <Spinner size={28} />
            <span className="text-body text-textmuted">Loading preview…</span>
          </div>
        ) : textState.error ? (
          <p className="rounded-md bg-dangerbg px-4 py-3 text-body text-danger">{textState.error}</p>
        ) : (
          <pre className="eh-doc-preview max-h-[58vh] overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-neutralbg p-4 font-mono text-[12px] leading-relaxed text-textprimary">
            {textState.text || 'This file is empty.'}
          </pre>
        )
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-neutralbg px-4 py-8 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-6 text-primary">
            <DocumentText size={24} />
          </span>
          <p className="text-body font-semibold text-textprimary">Preview isn&apos;t available for this file type</p>
          <p className="max-w-[360px] text-caption text-textmuted">
            Download {attachment.name} to open it in its native app. EventHub never runs uploaded files.
          </p>
        </div>
      )}
    </Sheet>
  );
}
