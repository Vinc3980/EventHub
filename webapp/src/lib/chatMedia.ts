/**
 * Chat attachment validation, limits and safe preview/download helpers.
 *
 * EventHub stores chat attachments locally as data URLs (or bundled /seed/
 * media paths for seeded demo rows). Everything that enters or leaves the
 * messaging layer goes through the allow-list rules below: only safe images,
 * videos and office/text documents are accepted, dangerous executable/macro
 * extensions are rejected outright, and previews never execute uploaded code.
 */
import { formatBytes, readFileAsDataUrlWithProgress } from './media';
import { id } from './ids';
import type { MessageAttachment } from '../models';

export type ChatAttachmentKind = 'image' | 'video' | 'document';

export interface ChatAttachmentLimits {
  maxImageBytes: number;
  maxVideoBytes: number;
  maxDocumentBytes: number;
  maxCombinedBytes: number;
  maxFilesPerMessage: number;
}

/** Configurable chat attachment limits (raise these in one place). */
export const CHAT_ATTACHMENT_LIMITS: ChatAttachmentLimits = {
  maxImageBytes: 10_000_000, // 10 MB per image
  maxVideoBytes: 50_000_000, // 50 MB per video
  maxDocumentBytes: 15_000_000, // 15 MB per document
  maxCombinedBytes: 120_000_000, // 120 MB across a single message
  maxFilesPerMessage: 10,
};

export type ChatAttachmentErrorCode =
  | 'empty'
  | 'dangerous'
  | 'unsupported'
  | 'mismatch'
  | 'too-large'
  | 'too-many'
  | 'combined-too-large'
  | 'unsafe-url';

export class ChatAttachmentError extends Error {
  readonly code: ChatAttachmentErrorCode;

  constructor(code: ChatAttachmentErrorCode, message: string) {
    super(message);
    this.name = 'ChatAttachmentError';
    this.code = code;
  }
}

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

const VIDEO_MIME_BY_EXT: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
};

const DOCUMENT_MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  csv: 'text/csv',
};

const DOCUMENT_MIME_ALIASES: Record<string, string[]> = {
  txt: ['text/plain'],
  csv: ['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel'],
};

/** Executable, script, markup and macro-enabled extensions that are never safe. */
export const DANGEROUS_EXTENSIONS: ReadonlySet<string> = new Set([
  'exe',
  'bat',
  'cmd',
  'com',
  'msi',
  'scr',
  'pif',
  'cpl',
  'ps1',
  'psm1',
  'vbs',
  'vbe',
  'wsf',
  'wsh',
  'hta',
  'gadget',
  'js',
  'mjs',
  'cjs',
  'jar',
  'sh',
  'bash',
  'php',
  'py',
  'rb',
  'pl',
  'html',
  'htm',
  'xhtml',
  'svg',
  'svgz',
  'dll',
  'lnk',
  'reg',
  'inf',
  'application',
  'app',
  'apk',
  'dmg',
  'iso',
  'img',
  'docm',
  'dotm',
  'xlsm',
  'xltm',
  'xlam',
  'xlsb',
  'pptm',
  'potm',
  'ppam',
  'zip',
  'rar',
  '7z',
  'tar',
  'gz',
  'torrent',
  'url',
]);

export const CHAT_ATTACHMENT_ACCEPT = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.txt',
  '.csv',
].join(',');

export function fileExtension(name: string): string {
  const base = name.trim().toLowerCase().replace(/\\/g, '/').split('/').pop() ?? '';
  const dot = base.lastIndexOf('.');
  if (dot < 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1);
}

export function isDangerousExtension(name: string): boolean {
  const base = name.trim().toLowerCase().replace(/\\/g, '/').split('/').pop() ?? '';
  const parts = base.split('.').slice(1).filter(Boolean);
  if (parts.length === 0) return false;
  return parts.some((part) => DANGEROUS_EXTENSIONS.has(part));
}

export interface ChatAttachmentClassification {
  kind: ChatAttachmentKind;
  mime: string;
  extension: string;
}

function normalizeMime(value: unknown): string {
  return typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
}

/**
 * Classify and validate a file using BOTH its extension and MIME type. Only
 * allow-listed combinations pass; mismatches (e.g. `.png` claiming to be HTML)
 * are rejected.
 */
export function classifyChatAttachment(input: {
  name: string;
  type: string;
  size?: number;
}): ChatAttachmentClassification {
  const name = (input.name ?? '').trim();
  if (name.length === 0) {
    throw new ChatAttachmentError('unsupported', 'The selected file has no name.');
  }
  if (isDangerousExtension(name)) {
    throw new ChatAttachmentError(
      'dangerous',
      `"${name}" is a blocked file type and can't be shared.`,
    );
  }
  const ext = fileExtension(name);
  const declared = normalizeMime(input.type);

  const imageMime = IMAGE_MIME_BY_EXT[ext];
  if (imageMime) {
    if (declared !== '' && declared !== 'application/octet-stream' && declared !== imageMime) {
      throw new ChatAttachmentError(
        'mismatch',
        `"${name}" doesn't match its file type. Choose a valid image.`,
      );
    }
    return { kind: 'image', mime: imageMime, extension: ext };
  }

  const videoMime = VIDEO_MIME_BY_EXT[ext];
  if (videoMime) {
    if (declared !== '' && declared !== 'application/octet-stream' && declared !== videoMime) {
      throw new ChatAttachmentError(
        'mismatch',
        `"${name}" doesn't match its file type. Choose an MP4 or WebM video.`,
      );
    }
    return { kind: 'video', mime: videoMime, extension: ext };
  }

  const documentMime = DOCUMENT_MIME_BY_EXT[ext];
  if (documentMime) {
    const allowed = DOCUMENT_MIME_ALIASES[ext] ?? [documentMime];
    if (
      declared !== '' &&
      declared !== 'application/octet-stream' &&
      !allowed.includes(declared)
    ) {
      throw new ChatAttachmentError(
        'mismatch',
        `"${name}" doesn't match its file type.`,
      );
    }
    return {
      kind: 'document',
      mime: declared !== '' && allowed.includes(declared) ? declared : documentMime,
      extension: ext,
    };
  }

  throw new ChatAttachmentError(
    'unsupported',
    `"${name}" is not a supported file. Share images (JPG, PNG, WebP, GIF), videos (MP4, WebM) or documents (PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, TXT, CSV).`,
  );
}

function maxBytesForKind(kind: ChatAttachmentKind, limits: ChatAttachmentLimits): number {
  if (kind === 'image') return limits.maxImageBytes;
  if (kind === 'video') return limits.maxVideoBytes;
  return limits.maxDocumentBytes;
}

/** Validate one file (name/type/size) against the allow-list and limits. */
export function validateChatAttachment(
  file: { name: string; type: string; size: number },
  limits: ChatAttachmentLimits = CHAT_ATTACHMENT_LIMITS,
): ChatAttachmentClassification {
  if (!file || file.size <= 0) {
    throw new ChatAttachmentError('empty', 'The selected file is empty.');
  }
  const classified = classifyChatAttachment(file);
  const maxBytes = maxBytesForKind(classified.kind, limits);
  if (file.size > maxBytes) {
    throw new ChatAttachmentError(
      'too-large',
      `"${file.name}" is too large. ${classified.kind === 'image' ? 'Images' : classified.kind === 'video' ? 'Videos' : 'Documents'} must be ${formatBytes(maxBytes)} or smaller.`,
    );
  }
  return classified;
}

/** Validate a batch before reading files (count + combined byte budget). */
export function validateChatAttachmentBatch(
  files: Array<{ name: string; type: string; size: number }>,
  existing: Array<{ size: number }> = [],
  limits: ChatAttachmentLimits = CHAT_ATTACHMENT_LIMITS,
): ChatAttachmentClassification[] {
  if (existing.length + files.length > limits.maxFilesPerMessage) {
    throw new ChatAttachmentError(
      'too-many',
      `You can attach up to ${limits.maxFilesPerMessage} files to one message.`,
    );
  }
  const existingBytes = existing.reduce((sum, item) => sum + Math.max(0, item.size || 0), 0);
  const processed: ChatAttachmentClassification[] = [];
  let total = existingBytes;
  for (const file of files) {
    processed.push(validateChatAttachment(file, limits));
    total += Math.max(0, file.size || 0);
  }
  if (total > limits.maxCombinedBytes) {
    throw new ChatAttachmentError(
      'combined-too-large',
      `Attachments are too large together. Keep one message under ${formatBytes(limits.maxCombinedBytes)}.`,
    );
  }
  return processed;
}

const DATA_URL_RE = /^data:([a-z0-9.+/-]+)((?:;[^,]*)?),(.*)$/is;

function allowedDataMime(mime: string): boolean {
  return (
    Object.values(IMAGE_MIME_BY_EXT).includes(mime) ||
    Object.values(VIDEO_MIME_BY_EXT).includes(mime) ||
    Object.values(DOCUMENT_MIME_BY_EXT).includes(mime)
  );
}

/** True when an attachment URL is an allow-listed data URL or bundled seed path. */
export function isSafeAttachmentUrl(url: string): boolean {
  if (typeof url !== 'string' || url.length === 0) return false;
  if (url.startsWith('data:')) {
    const match = DATA_URL_RE.exec(url);
    if (!match) return false;
    const mime = (match[1] ?? '').toLowerCase();
    return allowedDataMime(mime);
  }
  if (url.startsWith('/seed/images/') || url.startsWith('/seed/videos/') || url.startsWith('/seed/docs/')) {
    if (url.includes('..') || url.includes('\\')) return false;
    const ext = fileExtension(url.split('?')[0] ?? '');
    if (isDangerousExtension(url)) return false;
    if (url.startsWith('/seed/images/')) return Boolean(IMAGE_MIME_BY_EXT[ext]);
    if (url.startsWith('/seed/videos/')) return Boolean(VIDEO_MIME_BY_EXT[ext]);
    return Boolean(DOCUMENT_MIME_BY_EXT[ext]);
  }
  return false;
}

export function estimateDataUrlBytes(url: string): number {
  if (!url.startsWith('data:')) return url.length;
  const comma = url.indexOf(',');
  if (comma < 0) return 0;
  const meta = url.slice(0, comma);
  const payload = url.slice(comma + 1);
  if (/;base64/i.test(meta)) {
    const clean = payload.replace(/\s/g, '');
    const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
  }
  try {
    return decodeURIComponent(payload).length;
  } catch {
    return payload.length;
  }
}

/**
 * Backend-style attachment validation for message rows: checks declaration,
 * extension safety, MIME/kind match, size budgets and URL scheme.
 */
export function validateAttachmentMeta(
  raw: Partial<MessageAttachment> & Record<string, unknown>,
  limits: ChatAttachmentLimits = CHAT_ATTACHMENT_LIMITS,
): MessageAttachment {
  const name = typeof raw.name === 'string' && raw.name.trim().length > 0 ? raw.name.trim() : '';
  const url = typeof raw.url === 'string' ? raw.url : '';
  const mime = normalizeMime(raw.mime);
  const size = Number(raw.size ?? 0);
  const kind = raw.kind;
  if (name === '') {
    throw new ChatAttachmentError('unsupported', 'Attachment is missing a name.');
  }
  if (kind !== 'image' && kind !== 'video' && kind !== 'document') {
    throw new ChatAttachmentError('unsupported', 'Attachment type is not allowed.');
  }
  if (url.length === 0 || !isSafeAttachmentUrl(url)) {
    throw new ChatAttachmentError('unsafe-url', 'Attachment link is not allowed.');
  }
  if (isDangerousExtension(name)) {
    throw new ChatAttachmentError('dangerous', `"${name}" is a blocked file type.`);
  }
  const classified = classifyChatAttachment({ name, type: mime, size });
  if (classified.kind !== kind || classified.mime !== mime) {
    throw new ChatAttachmentError('mismatch', `"${name}" does not match its declared type.`);
  }
  if (!Number.isFinite(size) || size <= 0) {
    throw new ChatAttachmentError('empty', `"${name}" is empty.`);
  }
  const maxBytes = maxBytesForKind(kind, limits);
  if (size > maxBytes) {
    throw new ChatAttachmentError('too-large', `"${name}" exceeds the ${formatBytes(maxBytes)} limit.`);
  }
  if (url.startsWith('data:')) {
    const match = DATA_URL_RE.exec(url);
    const urlMime = (match?.[1] ?? '').toLowerCase();
    if (urlMime !== mime) {
      throw new ChatAttachmentError('mismatch', `"${name}" data does not match its type.`);
    }
  } else if (url.startsWith('/seed/images/') && kind !== 'image') {
    throw new ChatAttachmentError('mismatch', `"${name}" is not an image path.`);
  } else if (url.startsWith('/seed/videos/') && kind !== 'video') {
    throw new ChatAttachmentError('mismatch', `"${name}" is not a video path.`);
  }
  return {
    id: typeof raw.id === 'string' && raw.id.length > 0 ? raw.id : id('att'),
    name,
    url,
    kind,
    mime,
    size,
  };
}

/** Validate all attachments for a message, including count and combined size. */
export function validateAttachmentList(
  rawAttachments: unknown,
  limits: ChatAttachmentLimits = CHAT_ATTACHMENT_LIMITS,
): MessageAttachment[] {
  if (rawAttachments === undefined || rawAttachments === null) return [];
  if (!Array.isArray(rawAttachments)) {
    throw new ChatAttachmentError('unsupported', 'Attachments are invalid.');
  }
  if (rawAttachments.length > limits.maxFilesPerMessage) {
    throw new ChatAttachmentError(
      'too-many',
      `You can attach up to ${limits.maxFilesPerMessage} files to one message.`,
    );
  }
  const validated = rawAttachments.map((raw) =>
    validateAttachmentMeta((raw ?? {}) as Partial<MessageAttachment> & Record<string, unknown>, limits),
  );
  const total = validated.reduce((sum, att) => sum + att.size, 0);
  if (total > limits.maxCombinedBytes) {
    throw new ChatAttachmentError(
      'combined-too-large',
      `Attachments are too large together. Keep one message under ${formatBytes(limits.maxCombinedBytes)}.`,
    );
  }
  return validated;
}

/** Validate only image/video status media (documents are not status media). */
export function validateStatusMedia(input: {
  name: string;
  mime: string;
  size: number;
  kind: 'image' | 'video';
  url: string;
}): void {
  const classified = validateChatAttachment({
    name: input.name,
    type: input.mime,
    size: input.size,
  });
  if (classified.kind !== input.kind) {
    throw new ChatAttachmentError('mismatch', 'Status media must be an image or video.');
  }
  if (!isSafeAttachmentUrl(input.url)) {
    throw new ChatAttachmentError('unsafe-url', 'Status media link is not allowed.');
  }
  const match = DATA_URL_RE.exec(input.url);
  if (match && (match[1] ?? '').toLowerCase() !== classified.mime) {
    throw new ChatAttachmentError('mismatch', 'Status media does not match its file type.');
  }
}

/**
 * Validate + read a picked file into a ready-to-send MessageAttachment.
 * Progress is reported as a 0–100 percentage.
 */
export async function readChatAttachmentWithProgress(
  file: File,
  onProgress?: (percent: number) => void,
  limits: ChatAttachmentLimits = CHAT_ATTACHMENT_LIMITS,
): Promise<MessageAttachment> {
  const classified = validateChatAttachment(file, limits);
  onProgress?.(0);
  const url = await readFileAsDataUrlWithProgress(
    file,
    maxBytesForKind(classified.kind, limits),
    onProgress,
  );
  onProgress?.(100);
  return {
    id: id('att'),
    name: file.name || 'Attachment',
    url,
    kind: classified.kind,
    mime: classified.mime,
    size: file.size,
  };
}

/** Trigger a safe browser download for an already-authorized attachment. */
export function triggerAttachmentDownload(attachment: Pick<MessageAttachment, 'url' | 'name'>): void {
  if (typeof document === 'undefined') return;
  const anchor = document.createElement('a');
  anchor.href = attachment.url;
  anchor.download = attachment.name || 'attachment';
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function attachmentTypeLabel(attachment: Pick<MessageAttachment, 'name' | 'mime' | 'kind'>): string {
  const ext = fileExtension(attachment.name).toUpperCase();
  if (ext === 'PDF') return 'PDF document';
  if (ext === 'DOC' || ext === 'DOCX') return 'Word document';
  if (ext === 'XLS' || ext === 'XLSX') return 'Excel spreadsheet';
  if (ext === 'PPT' || ext === 'PPTX') return 'PowerPoint presentation';
  if (ext === 'TXT') return 'Text file';
  if (ext === 'CSV') return 'CSV spreadsheet';
  if (attachment.kind === 'image') return 'Image';
  if (attachment.kind === 'video') return 'Video';
  if (attachment.mime) return attachment.mime;
  return 'Document';
}

export type DocumentPreviewKind = 'pdf' | 'text' | 'none';

export function documentPreviewKind(
  attachment: Pick<MessageAttachment, 'name' | 'mime'>,
): DocumentPreviewKind {
  const ext = fileExtension(attachment.name);
  const mime = normalizeMime(attachment.mime);
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (ext === 'txt' || ext === 'csv' || mime === 'text/plain' || mime === 'text/csv') {
    return 'text';
  }
  return 'none';
}

/**
 * Decode a small text preview from a safe text/CSV data URL. Plain text is
 * rendered as text in the UI (never HTML), so uploaded content is never executed.
 */
export async function readTextPreview(url: string, maxChars = 20_000): Promise<string> {
  if (!isSafeAttachmentUrl(url)) {
    throw new ChatAttachmentError('unsafe-url', 'Preview link is not allowed.');
  }
  let decoded = '';
  if (url.startsWith('data:')) {
    const comma = url.indexOf(',');
    if (comma < 0) return '';
    const meta = url.slice(0, comma);
    const payload = url.slice(comma + 1);
    if (/;base64/i.test(meta)) {
      const binary = atob(payload);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      if (typeof TextDecoder !== 'undefined') {
        decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      } else {
        decoded = binary;
      }
    } else {
      try {
        decoded = decodeURIComponent(payload);
      } catch {
        decoded = payload;
      }
    }
  } else {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Preview unavailable.');
    decoded = await response.text();
  }
  if (decoded.length > maxChars) {
    return `${decoded.slice(0, maxChars)}\n…`;
  }
  return decoded;
}

export { formatBytes };
