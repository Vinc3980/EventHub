/**
 * Share/copy helpers used by the social feed.
 *
 * Links are built against the deployed base URL (the app also runs from a
 * project sub-path on GitHub Pages) and must open the exact event or post.
 */

function basePrefix(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base.slice(0, -1) : base;
}

/** Absolute URL for an in-app path, honouring the Vite base URL. */
export function appUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const prefix = `${basePrefix()}${cleanPath}`;
  if (typeof window === 'undefined') return prefix;
  return `${window.location.origin}${prefix}`;
}

/** Deep link that scrolls the feed to a post and opens it. */
export function postLink(postId: string): string {
  return appUrl(`/home?post=${encodeURIComponent(postId)}`);
}

export function eventLink(eventId: string): string {
  return appUrl(`/event/${encodeURIComponent(eventId)}`);
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

async function legacyCopy(text: string): Promise<boolean> {
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '-9999px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Copies text to the clipboard, falling back to the legacy path. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy copy path
  }
  return legacyCopy(text);
}

/**
 * Tries the native share sheet first (mobile), then falls back to copying the
 * link. A user-cancelled native share is reported as `cancelled`, not an error.
 */
export async function shareLink({
  title,
  text,
  url,
}: {
  title: string;
  text?: string;
  url: string;
}): Promise<ShareOutcome> {
  const nav = navigator as Navigator & {
    share?: (data: ShareData) => Promise<void>;
  };
  if (typeof nav.share === 'function') {
    try {
      await nav.share({ title, text, url });
      return 'shared';
    } catch (err) {
      if (
        err instanceof DOMException &&
        (err.name === 'AbortError' || err.name === 'NotAllowedError')
      ) {
        return 'cancelled';
      }
      // Any other failure: fall back to copying the link.
    }
  }
  return (await copyText(url)) ? 'copied' : 'failed';
}
