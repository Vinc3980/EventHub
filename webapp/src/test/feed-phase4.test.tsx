import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { db, setSessionUid } from '../db/db';
import { followService } from '../services/followService';
import { seedIfEmpty } from '../services/seedService';
import { Post } from '../models';
import { AppVideoPlayer } from '../components/media/AppVideoPlayer';
import { resetDatabase } from './setup';

const FEED_PAGE = 8;

interface StoredPost {
  id: string;
  authorId: string;
  mediaUrl: string;
  isVideo: boolean;
  timestamp: string;
}

async function seededPosts(): Promise<StoredPost[]> {
  const rows = (await db.posts.toArray()) as unknown as StoredPost[];
  return rows.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );
}

function articleIds(): string[] {
  return Array.from(document.querySelectorAll('article[data-post-id]')).map(
    (el) => el.getAttribute('data-post-id') ?? '',
  );
}

function articleCount(): number {
  return document.querySelectorAll('article[data-post-id]').length;
}

async function putPost(init: {
  id: string;
  authorId?: string;
  text: string;
  mediaUrl?: string;
  mediaUrls?: string[];
  isVideo?: boolean;
  timestamp: Date;
}): Promise<void> {
  const post = new Post({
    id: init.id,
    authorId: init.authorId ?? 'org-2',
    text: init.text,
    mediaUrl: init.mediaUrl ?? '',
    mediaUrls: init.mediaUrls,
    isVideo: init.isVideo ?? false,
    timestamp: init.timestamp,
  });
  await db.posts.put({ ...post.toMap(), id: init.id });
}

async function renderHome(path = '/home'): Promise<void> {
  await setSessionUid('att-1');
  window.history.pushState({}, '', path);
  render(<App />);
  await waitFor(() => expect(articleCount()).toBeGreaterThan(0), { timeout: 10_000 });
}

function navGroup(): HTMLElement {
  return screen.getByRole('group', { name: 'Post navigation' });
}

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('feed polish — progressive rendering', () => {
  it('renders the first page, loads more on demand, and marks the end of the feed', async () => {
    await seedIfEmpty();
    const total = await db.posts.count();

    await renderHome();
    const firstPage = Math.min(FEED_PAGE, total);
    expect(articleCount()).toBe(firstPage);

    const loadMore = screen.getByRole('button', { name: /^Load more posts/ });
    expect(loadMore).toHaveTextContent(`+${total - firstPage}`);

    await userEvent.click(loadMore);
    await waitFor(() => expect(articleCount()).toBe(Math.min(firstPage * 2, total)));

    // Keep growing until every post is in the DOM; the button retires itself.
    for (let guard = 0; guard < 10; guard += 1) {
      const button = screen.queryByRole('button', { name: /^Load more posts/ });
      if (!button) break;
      const before = articleCount();
      await userEvent.click(button);
      await waitFor(() => expect(articleCount()).toBeGreaterThan(before));
    }

    expect(articleCount()).toBe(total);
    expect(
      screen.queryByRole('button', { name: /^Load more posts/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('You have reached the end of this feed.'),
    ).toBeInTheDocument();
  }, 45_000);

  it('shows the branded empty state when the feed has no posts', async () => {
    // No seed: the For You feed is genuinely empty.
    await setSessionUid('att-1');
    window.history.pushState({}, '', '/home');
    render(<App />);

    expect(await screen.findByText(/No posts yet/, {}, { timeout: 10_000 })).toBeInTheDocument();
    expect(articleCount()).toBe(0);
    expect(screen.queryByRole('group', { name: 'Post navigation' })).not.toBeInTheDocument();
  }, 30_000);
});

describe('feed polish — previous / next post', () => {
  it('steps through posts, grows the window, keeps comments in context, and stops at the ends', async () => {
    await seedIfEmpty();
    const total = await db.posts.count();
    await renderHome();

    const nav = navGroup();
    // The feed auto-selects the first post on load.
    await waitFor(() => expect(nav).toHaveTextContent(`1 / ${total}`));
    expect(within(nav).getByRole('button', { name: 'Previous post' })).toBeDisabled();

    await userEvent.click(within(nav).getByRole('button', { name: 'Next post' }));
    await waitFor(() => expect(nav).toHaveTextContent(`2 / ${total}`));

    const secondArticle = document.querySelector('[data-selected="true"]');
    expect(secondArticle).not.toBeNull();
    expect(
      within(secondArticle as HTMLElement).getByRole('button', { name: /^View comments/ }),
    ).toHaveAttribute('aria-pressed', 'true');

    // A deep step past the initial window must mount the target post.
    const targetIndex = FEED_PAGE + 2;
    for (let i = 1; i < targetIndex; i += 1) {
      await userEvent.click(within(nav).getByRole('button', { name: 'Next post' }));
    }
    await waitFor(() => expect(nav).toHaveTextContent(`${targetIndex + 1} / ${total}`));

    const sorted = await seededPosts();
    const targetId = sorted[targetIndex].id;
    await waitFor(() =>
      expect(document.getElementById(`post-${targetId}`)).not.toBeNull(),
    );
    expect(document.getElementById(`post-${targetId}`)).toHaveAttribute('data-selected', 'true');

    // Stepping back keeps the window (no duplicate mounts) and updates context.
    await userEvent.click(within(nav).getByRole('button', { name: 'Previous post' }));
    await waitFor(() => expect(nav).toHaveTextContent(`${targetIndex} / ${total}`));

    // Jumping to the last post disables Next.
    for (let i = targetIndex; i < total; i += 1) {
      await userEvent.click(within(nav).getByRole('button', { name: 'Next post' }));
    }
    await waitFor(() => expect(nav).toHaveTextContent(`${total} / ${total}`));
    expect(within(nav).getByRole('button', { name: 'Next post' })).toBeDisabled();

    // No duplicated posts in the list.
    const ids = articleIds();
    expect(new Set(ids).size).toBe(ids.length);
  }, 60_000);

  it('resets the window and selection when switching feed tabs', async () => {
    await seedIfEmpty();
    await followService.toggleFollow('att-1', 'org-1');
    const sorted = await seededPosts();
    const total = sorted.length;
    const followedIds = new Set(
      (await db.follows.toArray())
        .filter((row) => row.followerId === 'att-1')
        .map((row) => String(row.followingId)),
    );
    const followingTotal = sorted.filter((post) => followedIds.has(post.authorId)).length;

    await renderHome();
    const nav = navGroup();
    await waitFor(() => expect(nav).toHaveTextContent(`1 / ${total}`));

    await userEvent.click(screen.getByRole('tab', { name: 'Following' }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Following' })).toHaveAttribute(
        'aria-selected',
        'true',
      ),
    );
    await waitFor(() =>
      expect(nav).toHaveTextContent(`1 / ${followingTotal}`),
    );
    expect(articleCount()).toBe(Math.min(FEED_PAGE, followingTotal));
    for (const id of articleIds()) {
      const row = (await db.posts.get(id)) as unknown as StoredPost;
      expect(followedIds.has(row.authorId)).toBe(true);
    }

    await userEvent.click(screen.getByRole('tab', { name: 'For You' }));
    await waitFor(() => expect(nav).toHaveTextContent(`1 / ${total}`));
    expect(articleCount()).toBe(Math.min(FEED_PAGE, total));
  }, 45_000);
});

describe('feed polish — image galleries', () => {
  it('steps through gallery images and opens/closes the lightbox with the keyboard', async () => {
    await seedIfEmpty();
    await putPost({
      id: 'gallery-post',
      text: 'Gallery test post',
      mediaUrls: [
        '/seed/images/gallery-1.webp',
        '/seed/images/gallery-2.webp',
        '/seed/images/gallery-3.webp',
      ],
      timestamp: new Date(Date.now() + 120_000),
    });
    await renderHome();

    const article = document.getElementById('post-gallery-post');
    if (!article) throw new Error('gallery post did not render');
    const scope = within(article);

    expect(scope.getByText('1 / 3')).toBeInTheDocument();
    await userEvent.click(scope.getByRole('button', { name: 'Next media' }));
    expect(scope.getByText('2 / 3')).toBeInTheDocument();
    expect(scope.getByRole('img', { name: /\(2 of 3\)/ })).toBeInTheDocument();

    await userEvent.click(scope.getByRole('button', { name: 'Open image 2 of 3' }));
    const dialog = await screen.findByRole('dialog', { name: 'Image viewer' });
    expect(within(dialog).getByText('2 / 3')).toBeInTheDocument();

    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(within(dialog).getByText('3 / 3')).toBeInTheDocument());

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Image viewer' })).toBeNull());
  }, 30_000);

  it('offers a retry when an image fails to load', async () => {
    await seedIfEmpty();
    const src = '/seed/images/broken-image.webp';
    await putPost({
      id: 'broken-image-post',
      text: 'Broken image',
      mediaUrl: src,
      timestamp: new Date(Date.now() + 120_000),
    });
    await renderHome();

    const article = document.getElementById('post-broken-image-post');
    if (!article) throw new Error('image post did not render');
    const scope = within(article);

    const image = article.querySelector(`img[src="${src}"]`);
    expect(image).not.toBeNull();
    fireEvent.error(image as HTMLImageElement);

    expect(await scope.findByText('This media could not be loaded.')).toBeInTheDocument();
    await userEvent.click(scope.getByRole('button', { name: 'Retry' }));
    await waitFor(() =>
      expect(article.querySelector(`img[src="${src}"]`)).not.toBeNull(),
    );
  }, 30_000);
});

describe('feed polish — video controls', () => {
  it('never autoplays with sound and exposes mute, volume, speed, seek and fullscreen', async () => {
    await seedIfEmpty();
    await putPost({
      id: 'video-post',
      text: 'Video test post',
      mediaUrl: '/seed/videos/social-party-night.mp4',
      isVideo: true,
      timestamp: new Date(Date.now() + 120_000),
    });
    await renderHome();

    const article = document.getElementById('post-video-post');
    if (!article) throw new Error('video post did not render');
    const scope = within(article);
    const video = article.querySelector('video') as HTMLVideoElement;
    expect(video).not.toBeNull();

    // Muted by default; no `autoplay` attribute means sound never starts on its own.
    expect(video.muted).toBe(true);
    expect(video.autoplay).toBe(false);
    expect(scope.getByRole('slider', { name: 'Seek' })).toBeInTheDocument();
    expect(scope.getByRole('button', { name: 'Fullscreen' })).toBeInTheDocument();

    await userEvent.click(scope.getByRole('button', { name: 'Unmute' }));
    expect(video.muted).toBe(false);
    expect(scope.getByRole('button', { name: 'Mute' })).toBeInTheDocument();

    fireEvent.change(scope.getByRole('slider', { name: 'Volume' }), {
      target: { value: '0.35' },
    });
    expect(video.volume).toBeCloseTo(0.35, 5);

    await userEvent.click(scope.getByRole('button', { name: 'Playback speed: 1×' }));
    expect(
      scope.getByRole('button', { name: 'Playback speed: 1.25×' }),
    ).toBeInTheDocument();
    expect(video.playbackRate).toBeCloseTo(1.25, 5);

    // Play/pause feedback follows the media events.
    fireEvent.play(video);
    expect(await scope.findByRole('button', { name: 'Pause' })).toBeInTheDocument();
    fireEvent.pause(video);
    expect(await scope.findByRole('button', { name: 'Play' })).toBeInTheDocument();
  }, 30_000);

  it('pauses the previously playing video when another starts', async () => {
    await seedIfEmpty();
    await putPost({
      id: 'video-a',
      text: 'First video',
      mediaUrl: '/seed/videos/social-party-night.mp4',
      isVideo: true,
      timestamp: new Date(Date.now() + 120_000),
    });
    await renderHome();

    const pauseSpy = vi
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => undefined);

    const videos = Array.from(document.querySelectorAll('video'));
    expect(videos.length).toBeGreaterThanOrEqual(2);

    fireEvent.play(videos[0]);
    expect(pauseSpy).not.toHaveBeenCalled();

    fireEvent.play(videos[1]);
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(pauseSpy.mock.contexts[0]).toBe(videos[0]);
  }, 30_000);

  it('shows an error with retry when a video cannot play', async () => {
    await seedIfEmpty();
    await putPost({
      id: 'video-error-post',
      text: 'Broken video',
      mediaUrl: '/seed/videos/missing.mp4',
      isVideo: true,
      timestamp: new Date(Date.now() + 120_000),
    });
    // jsdom has no media pipeline; fake the reload calls the retry performs.
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    await renderHome();

    const article = document.getElementById('post-video-error-post');
    if (!article) throw new Error('video post did not render');
    const scope = within(article);

    fireEvent.error(article.querySelector('video') as HTMLVideoElement);
    expect(await scope.findByText('Video could not be played.')).toBeInTheDocument();

    await userEvent.click(scope.getByRole('button', { name: 'Retry' }));
    await waitFor(() =>
      expect(scope.queryByText('Video could not be played.')).toBeNull(),
    );
  }, 30_000);

  it('toggles optional captions in the player', async () => {
    render(
      <AppVideoPlayer
        src="/seed/videos/social-party-night.mp4"
        captionsSrc="/seed/captions.vtt"
      />,
    );

    const cc = screen.getByRole('button', { name: 'Turn captions off' });
    expect(cc).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(cc);
    expect(screen.getByRole('button', { name: 'Turn captions on' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  }, 20_000);
});

describe('feed polish — deep links', () => {
  it('opens and selects a shared post beyond the first render window', async () => {
    await seedIfEmpty();
    const sorted = await seededPosts();
    const targetIndex = 12;
    const target = sorted[targetIndex];

    await renderHome(`/home?post=${target.id}`);

    const article = await waitFor(
      () => {
        const el = document.getElementById(`post-${target.id}`);
        if (!el) throw new Error('deep-linked post did not render');
        return el;
      },
      { timeout: 10_000 },
    );
    expect(article).toHaveAttribute('data-selected', 'true');
    await waitFor(() => expect(article.className).toContain('ring-brandviolet'));
    expect(
      within(article).getByRole('button', { name: /^View comments/ }),
    ).toHaveAttribute('aria-pressed', 'true');

    await waitFor(() =>
      expect(navGroup()).toHaveTextContent(`${targetIndex + 1} / ${sorted.length}`),
    );
    expect(await screen.findByRole('heading', { name: /^Comments/ })).toBeInTheDocument();
  }, 30_000);
});
