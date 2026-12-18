export type MediaKind = 'image' | 'video';

export interface MediaLimits {
  maxImageBytes: number;
  maxVideoBytes: number;
  maxCombinedBytes: number;
  maxFiles: number;
}

/**
 * Configurable starting targets for post uploads.
 *
 * Storage note: EventHub web currently stores post media as data URLs in local
 * IndexedDB (no external object-storage/upload server). These limits are kept
 * moderate to avoid browser memory/storage pressure. If a deployment adds a
 * real upload backend, raise these in one place.
 */
export const POST_MEDIA_LIMITS: MediaLimits = {
  maxImageBytes: 10_000_000, // ~10 MB per image
  maxVideoBytes: 100_000_000, // ~100 MB per video
  maxCombinedBytes: 250_000_000, // ~250 MB total per post
  maxFiles: 12,
};

export const MAX_IMAGE_BYTES = POST_MEDIA_LIMITS.maxImageBytes;
export const MAX_POST_VIDEO_BYTES = POST_MEDIA_LIMITS.maxVideoBytes;
export const MAX_COVER_IMAGE_BYTES = 3_000_000;
export const MAX_COVER_VIDEO_BYTES = 20_000_000;

export const SUPPORTED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const SUPPORTED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
]);

/** Rejected when a file exceeds the caller's byte budget. */
export class MediaSizeError extends Error {
  readonly maxBytes: number;

  constructor(maxBytes: number) {
    super('file too large');
    this.name = 'MediaSizeError';
    this.maxBytes = maxBytes;
  }
}

export class MediaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaValidationError';
  }
}

/** 'image' / 'video' from the browser's MIME type, else null (unsupported file). */
export function mediaKindOf(file: File): MediaKind | null {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  return null;
}

export function isSupportedMediaFile(file: File): boolean {
  return SUPPORTED_IMAGE_MIME_TYPES.has(file.type) || SUPPORTED_VIDEO_MIME_TYPES.has(file.type);
}

export function validateMediaFile(file: File, limits: MediaLimits = POST_MEDIA_LIMITS): MediaKind {
  if (!file || file.size <= 0) {
    throw new MediaValidationError('The selected file is empty.');
  }
  const kind = mediaKindOf(file);
  if (!kind || !isSupportedMediaFile(file)) {
    throw new MediaValidationError(
      'Unsupported format. Use JPG, PNG, WebP images, or MP4/WebM videos.',
    );
  }
  const maxBytes = kind === 'video' ? limits.maxVideoBytes : limits.maxImageBytes;
  if (file.size > maxBytes) {
    throw new MediaSizeError(maxBytes);
  }
  return kind;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(bytes % 1_000_000 === 0 ? 0 : 1)} MB`;
  if (bytes >= 1_000) return `${Math.round(bytes / 1_000)} KB`;
  return `${bytes} B`;
}

/**
 * Reads a local file as a base64 data URL (WebDB has no blob store, so media
 * lives inline). Rejects with MediaSizeError when the file is over maxBytes.
 */
export function readFileAsDataUrl(file: File, maxBytes: number): Promise<string> {
  return readFileAsDataUrlWithProgress(file, maxBytes);
}

export function readFileAsDataUrlWithProgress(
  file: File,
  maxBytes: number,
  onProgress?: (percent: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > maxBytes) {
      reject(new MediaSizeError(maxBytes));
      return;
    }
    const reader = new FileReader();
    reader.onprogress = (event) => {
      if (!onProgress || !event.lengthComputable) return;
      onProgress(Math.max(0, Math.min(100, Math.round((event.loaded / event.total) * 100))));
    };
    reader.onload = () => {
      onProgress?.(100);
      resolve(String(reader.result ?? ''));
    };
    reader.onerror = () => reject(new Error('could not read file'));
    reader.readAsDataURL(file);
  });
}
