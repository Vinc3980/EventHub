/**
 * Poster-frame convention for bundled seed clips.
 *
 * Every `public/seed/videos/*.mp4` ships a generated `<name>.poster.jpg` sibling
 * (`npm run seed:posters`), so the feed and hero can show a frame before play.
 * Device uploads have no sibling frame and return `undefined`.
 */
export function seedVideoPoster(url: string | null | undefined): string | undefined {
  const value = (url ?? '').trim();
  if (value === '' || !value.includes('/seed/')) return undefined;
  const [path] = value.split(/[?#]/);
  if (!path.toLowerCase().endsWith('.mp4')) return undefined;
  return `${path.slice(0, -4)}.poster.jpg`;
}
