/**
 * Generates poster frames for the bundled seed videos.
 *
 *   npm run seed:posters   (or: node scripts/make-seed-posters.mjs)
 *
 * For every `public/seed/videos/*.mp4` writes `<name>.poster.jpg` next to it —
 * the feed, gallery and event covers show this frame until the clip plays.
 * Requires the devDependency `ffmpeg-static`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ffmpegPath from 'ffmpeg-static';

const dir = fileURLToPath(new URL('../public/seed/videos/', import.meta.url));
mkdirSync(dir, { recursive: true });
let created = 0;

for (const name of readdirSync(dir).sort()) {
  if (!name.toLowerCase().endsWith('.mp4')) continue;
  const source = join(dir, name);
  const poster = source.replace(/\.mp4$/i, '.poster.jpg');
  const needsPoster =
    !existsSync(poster) || statSync(poster).mtimeMs < statSync(source).mtimeMs;
  if (!needsPoster) continue;

  execFileSync(
    ffmpegPath,
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-ss',
      '1.5',
      '-i',
      source,
      '-frames:v',
      '1',
      '-vf',
      'scale=640:-2',
      '-q:v',
      '5',
      poster,
    ],
    { stdio: 'inherit' },
  );
  created += 1;
  console.log(`wrote ${poster.slice(poster.indexOf('seed'))} (${kb(poster)} KB)`);
}

console.log(`done — ${created} poster(s) generated`);

function kb(path) {
  return Math.round(statSync(path).size / 1024);
}
