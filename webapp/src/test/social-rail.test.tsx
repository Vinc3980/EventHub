import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { db, setSessionUid } from '../db/db';
import { authService } from '../services/authService';
import { seedIfEmpty } from '../services/seedService';
import { Post } from '../models';
import { resetDatabase } from './setup';

const POST_ID = 'rail-post';
const CAPTION = 'Rail test caption';

async function seedViewer(): Promise<void> {
  await seedIfEmpty();
  // Make sure the creator is not followed yet so the follow action starts clean.
  await db.follows
    .filter((row) => row.followerId === 'att-1' && row.followingId === 'org-2')
    .delete();
}

async function putRailPost(authorId = 'org-2'): Promise<void> {
  const post = new Post({
    id: POST_ID,
    authorId,
    text: CAPTION,
    mediaUrl: '',
    timestamp: new Date(Date.now() + 60_000),
  });
  await db.posts.put({ ...post.toMap(), id: POST_ID });
}

async function renderHome(): Promise<HTMLElement> {
  await setSessionUid('att-1');
  window.history.pushState({}, '', '/home');
  render(<App />);
  await screen.findByText(CAPTION, {}, { timeout: 10_000 });
  const article = document.getElementById(`post-${POST_ID}`);
  if (!article) throw new Error('rail post did not render');
  return article;
}

function stubClipboard(): ReturnType<typeof vi.fn> {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  Object.defineProperty(navigator, 'share', {
    value: undefined,
    configurable: true,
  });
  return writeText;
}

beforeEach(async () => {
  await resetDatabase();
});

describe('feed action rail — engagement', () => {
  it('likes and unlikes a post, persisting both states', async () => {
    await seedViewer();
    await putRailPost();
    const article = await renderHome();

    await userEvent.click(within(article).getByRole('button', { name: /^Like post/ }));
    await waitFor(async () => {
      const row = await db.posts.get(POST_ID);
      expect(row?.likeIds).toContain('att-1');
    });
    expect(
      within(article).getByRole('button', { name: /^Unlike post/ }),
    ).toHaveAttribute('aria-pressed', 'true');

    await userEvent.click(within(article).getByRole('button', { name: /^Unlike post/ }));
    await waitFor(async () => {
      const row = await db.posts.get(POST_ID);
      expect(row?.likeIds ?? []).not.toContain('att-1');
    });
    expect(within(article).getByRole('button', { name: /^Like post/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  }, 30_000);

  it('saves a post once and removes it on the second tap', async () => {
    await seedViewer();
    await putRailPost();
    const article = await renderHome();

    await userEvent.click(within(article).getByRole('button', { name: 'Save post' }));
    await waitFor(async () => {
      const user = await db.users.get('att-1');
      expect(user?.savedPostIds ?? []).toEqual([POST_ID]);
    });

    // The action flips to "Remove saved post"; a double tap must not duplicate.
    const remove = await within(article).findByRole('button', {
      name: 'Remove saved post',
    });
    await userEvent.click(remove);
    await waitFor(async () => {
      const user = await db.users.get('att-1');
      expect(user?.savedPostIds ?? []).toEqual([]);
    });
  }, 30_000);

  it('follows and unfollows the creator from the action rail', async () => {
    await seedViewer();
    await putRailPost('org-2');
    const article = await renderHome();

    await userEvent.click(
      within(article).getByRole('button', { name: 'Follow creator' }),
    );
    await waitFor(async () => {
      const edge = await db.follows.get('att-1_org-2');
      expect(edge).toBeTruthy();
    });

    await userEvent.click(
      within(article).getByRole('button', { name: 'Unfollow creator' }),
    );
    await waitFor(async () => {
      expect(await db.follows.get('att-1_org-2')).toBeUndefined();
    });
  }, 30_000);

  it('hides a post from the feed and persists the hidden id', async () => {
    await seedViewer();
    await putRailPost();
    const article = await renderHome();

    await userEvent.click(
      within(article).getByRole('button', { name: 'More actions' }),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Hide post' }));

    await waitFor(() => {
      expect(document.getElementById(`post-${POST_ID}`)).toBeNull();
    });
    const user = await db.users.get('att-1');
    expect(user?.hiddenPostIds ?? []).toContain(POST_ID);
  }, 30_000);

  it('shares a deep link that opens the post and reports it through moderation', async () => {
    const writeText = stubClipboard();
    await seedViewer();
    await putRailPost();
    const article = await renderHome();

    await userEvent.click(within(article).getByRole('button', { name: 'Share post' }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining(`/home?post=${POST_ID}`),
      );
    });
    expect(await screen.findByText('Link copied to clipboard.')).toBeInTheDocument();

    await userEvent.click(
      within(article).getByRole('button', { name: 'More actions' }),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Report post' }));

    const dialog = await screen.findByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('radio', { name: 'Spam or misleading' }),
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Submit' }));

    await waitFor(async () => {
      const reports = await db.reports.toArray();
      expect(reports).toHaveLength(1);
      expect(reports[0].targetType).toBe('post');
      expect(reports[0].targetId).toBe(POST_ID);
    });
  }, 30_000);

  it('opens the shared post from a ?post= link with its comments selected', async () => {
    await seedViewer();
    await putRailPost();
    await setSessionUid('att-1');
    window.history.pushState({}, '', `/home?post=${POST_ID}`);
    render(<App />);

    const article = await waitFor(
      () => {
        const el = document.getElementById(`post-${POST_ID}`);
        if (!el) throw new Error('post not rendered');
        return el;
      },
      { timeout: 10_000 },
    );
    await waitFor(() => expect(article.className).toContain('ring-brandviolet'));
    await waitFor(() =>
      expect(
        within(article).getByRole('button', { name: /^View comments/ }),
      ).toHaveAttribute('aria-pressed', 'true'),
    );
    expect(await screen.findByRole('heading', { name: /^Comments/ })).toBeInTheDocument();
  }, 30_000);

  it('shows saved posts in the Saved section and links back to the post', async () => {
    await seedViewer();
    await putRailPost();
    await authService.toggleSavePost('att-1', POST_ID);
    await setSessionUid('att-1');
    window.history.pushState({}, '', '/saved');
    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Saved posts' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
    const link = await screen.findByRole('link', { name: new RegExp(CAPTION) });
    expect(link).toHaveAttribute('href', `/home?post=${POST_ID}`);
  }, 30_000);
});
