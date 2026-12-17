import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

async function putRailPost(authorId = 'org-2', eventId?: string): Promise<void> {
  const post = new Post({
    id: POST_ID,
    authorId,
    eventId,
    text: CAPTION,
    mediaUrl: '',
    timestamp: new Date(Date.now() + 60_000),
  });
  await db.posts.put({ ...post.toMap(), id: POST_ID });
}

function resizeTo(width: number): void {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
  window.dispatchEvent(new Event('resize'));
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

afterEach(() => {
  vi.restoreAllMocks();
  resizeTo(1024);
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

  it('keeps a like after the feed is reloaded', async () => {
    await seedViewer();
    await putRailPost();
    await setSessionUid('att-1');
    window.history.pushState({}, '', '/home');
    const view = render(<App />);
    await screen.findByText(CAPTION, {}, { timeout: 10_000 });
    const article = document.getElementById(`post-${POST_ID}`);
    if (!article) throw new Error('rail post did not render');

    await userEvent.click(within(article).getByRole('button', { name: /^Like post/ }));
    await waitFor(async () => {
      expect((await db.posts.get(POST_ID))?.likeIds).toContain('att-1');
    });

    view.unmount();
    window.history.pushState({}, '', '/home');
    render(<App />);
    const reloaded = await waitFor(
      () => {
        const el = document.getElementById(`post-${POST_ID}`);
        if (!el) throw new Error('rail post did not remount');
        return el;
      },
      { timeout: 10_000 },
    );
    expect(
      within(reloaded).getByRole('button', { name: /^Unlike post/ }),
    ).toHaveAttribute('aria-pressed', 'true');
  }, 30_000);

  it('follows a creator, updates the Following feed live, and removes the post on unfollow', async () => {
    await seedViewer();
    await putRailPost('org-2');
    const article = await renderHome();

    await userEvent.click(within(article).getByRole('button', { name: 'Follow creator' }));
    await waitFor(async () => {
      expect(await db.follows.get('att-1_org-2')).toBeTruthy();
    });

    await userEvent.click(screen.getByRole('tab', { name: 'Following' }));
    const followingArticle = await waitFor(
      () => {
        const el = document.getElementById(`post-${POST_ID}`);
        if (!el) throw new Error('followed post missing from Following feed');
        return el;
      },
      { timeout: 5000 },
    );
    expect(within(followingArticle).getByRole('button', { name: 'Unfollow creator' })).toBeInTheDocument();

    await userEvent.click(
      within(followingArticle).getByRole('button', { name: 'Unfollow creator' }),
    );
    await waitFor(() => {
      expect(document.getElementById(`post-${POST_ID}`)).toBeNull();
    });
    expect(await db.follows.get('att-1_org-2')).toBeUndefined();
  }, 30_000);

  it('does not offer follow controls on the viewer\'s own post', async () => {
    await seedViewer();
    await putRailPost('att-1');
    const article = await renderHome();

    expect(within(article).queryByRole('button', { name: /Follow creator|Unfollow creator/ })).toBeNull();
    expect(within(article).queryByRole('button', { name: /^Follow Nana|^Following Nana/ })).toBeNull();
  }, 30_000);

  it('blocks following a creator who has blocked the viewer and reports why', async () => {
    await seedViewer();
    await putRailPost('org-2');
    const target = (await db.users.get('org-2'))!;
    await db.users.put({ ...target, blockedUids: ['att-1'] });
    const article = await renderHome();

    await userEvent.click(within(article).getByRole('button', { name: 'Follow creator' }));
    expect(
      await screen.findByText('Could not update follow: You cannot follow this account.'),
    ).toBeInTheDocument();
    expect(await db.follows.get('att-1_org-2')).toBeUndefined();
    expect(within(article).getByRole('button', { name: 'Follow creator' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  }, 30_000);

  it('switches the comments panel to the clicked post and focuses the composer', async () => {
    resizeTo(1440);
    await seedViewer();
    await putRailPost('org-2');
    const article = await renderHome();
    const railPostComments = within(article).getByRole('button', { name: /^View comments/ });
    await waitFor(() => expect(railPostComments).toHaveAttribute('aria-pressed', 'true'));

    const other = Array.from(
      document.querySelectorAll<HTMLElement>('article[data-post-id]'),
    ).find((el) => el.id !== `post-${POST_ID}`);
    if (!other) throw new Error('expected a second seeded post');
    const otherComments = within(other).getByRole('button', { name: /^View comments/ });
    await userEvent.click(otherComments);

    await waitFor(() => expect(otherComments).toHaveAttribute('aria-pressed', 'true'));
    expect(railPostComments).toHaveAttribute('aria-pressed', 'false');
    expect(await screen.findByRole('heading', { name: /^Comments/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Write a comment')).toHaveFocus());
  }, 30_000);

  it('uses the native share sheet when available', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await seedViewer();
    await putRailPost();
    const article = await renderHome();

    await userEvent.click(within(article).getByRole('button', { name: 'Share post' }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Post by Ama Mensah',
        text: CAPTION,
        url: expect.stringContaining(`/home?post=${POST_ID}`),
      }),
    );
    expect(await screen.findByText('Shared.')).toBeInTheDocument();
    expect(writeText).not.toHaveBeenCalled();
  }, 30_000);

  it('falls back to copying when native sharing fails and ignores a dismissed sheet', async () => {
    const share = vi.fn().mockRejectedValueOnce(new Error('Share unavailable'));
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await seedViewer();
    await putRailPost();
    const article = await renderHome();

    await userEvent.click(within(article).getByRole('button', { name: 'Share post' }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining(`/home?post=${POST_ID}`)),
    );
    expect(await screen.findByText('Link copied to clipboard.')).toBeInTheDocument();

    writeText.mockClear();
    share.mockRejectedValueOnce(new DOMException('Dismissed', 'AbortError'));
    await userEvent.click(within(article).getByRole('button', { name: 'Share post' }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByText('Shared.')).not.toBeInTheDocument();
  }, 30_000);

  it('supports copying post/event links, saving, and opening the creator profile from More actions', async () => {
    const writeText = stubClipboard();
    await seedViewer();
    await putRailPost('org-2', 'seed-1');
    const article = await renderHome();

    await userEvent.click(within(article).getByRole('button', { name: 'More actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Copy link' }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining(`/home?post=${POST_ID}`));
    expect(await screen.findByText('Post link copied.')).toBeInTheDocument();

    await userEvent.click(within(article).getByRole('button', { name: 'More actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Copy event link' }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/event/seed-1'));
    expect(await screen.findByText('Event link copied.')).toBeInTheDocument();

    await userEvent.click(within(article).getByRole('button', { name: 'More actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Save post' }));
    await waitFor(async () => {
      expect((await db.users.get('att-1'))?.savedPostIds).toEqual([POST_ID]);
    });
    expect(
      await within(article).findByRole('button', { name: 'Remove saved post' }),
    ).toBeInTheDocument();

    await userEvent.click(within(article).getByRole('button', { name: 'More actions' }));
    expect(
      await screen.findByRole('menuitem', { name: 'Remove from saved' }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('menuitem', { name: 'View creator profile' }));

    await waitFor(() => expect(window.location.pathname).toBe('/u/org-2'));
    expect(
      await screen.findByRole('heading', { name: 'Ama Mensah' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
  }, 30_000);
});
