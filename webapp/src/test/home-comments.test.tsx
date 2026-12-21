import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { setSessionUid } from '../db/db';
import { postService } from '../services';
import { seedIfEmpty } from '../services/seedService';
import { resetDatabase } from './setup';

const HEADING = { name: /^Comments/ } as const;

async function renderHome(): Promise<void> {
  await seedIfEmpty();
  await setSessionUid('att-1');
  window.history.pushState({}, '', '/home');
  render(<App />);
}

function resizeTo(width: number): void {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
  window.dispatchEvent(new Event('resize'));
}

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
  resizeTo(1024);
});

describe('home comment icon toggle', () => {
  it('closes the comments panel on a second click and keeps it closed (desktop)', async () => {
    await renderHome();

    let buttons = await screen.findAllByRole('button', { name: /^View comments/ }, {
      timeout: 10_000,
    });
    expect(buttons.length).toBeGreaterThan(1);

    // The panel auto-selects the first post on load.
    await waitFor(() => expect(buttons[0]).toHaveAttribute('aria-pressed', 'true'), {
      timeout: 5000,
    });
    expect(await screen.findByRole('heading', HEADING)).toBeInTheDocument();

    // Open a different post's comments.
    await userEvent.click(buttons[1]);
    await waitFor(() => expect(buttons[1]).toHaveAttribute('aria-pressed', 'true'));
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false');

    // Second click on the same icon closes the panel.
    await userEvent.click(buttons[1]);
    await waitFor(() =>
      expect(screen.getByText('Select a post to read its comments.')).toBeInTheDocument(),
    );
    expect(screen.queryByRole('heading', HEADING)).not.toBeInTheDocument();
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'false');

    // It must stay closed — the auto-select effect may not resurrect it.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(screen.queryByRole('heading', HEADING)).not.toBeInTheDocument();
    expect(screen.getByText('Select a post to read its comments.')).toBeInTheDocument();
    buttons = screen.getAllByRole('button', { name: /^View comments/ });
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false');
  }, 30_000);

  it('opens and dismisses the comments Sheet from the icon on mobile', async () => {
    resizeTo(390);
    await renderHome();

    const buttons = await screen.findAllByRole('button', { name: /^View comments/ }, {
      timeout: 10_000,
    });
    expect(buttons.length).toBeGreaterThan(0);

    await userEvent.click(buttons[0]);
    const dialog = await screen.findByRole('dialog', {}, { timeout: 10_000 });
    // The desktop panel is hidden by CSS (jsdom does not apply it), so scope
    // the assertions to the Sheet itself.
    expect(within(dialog).getByRole('heading', HEADING)).toBeInTheDocument();

    await userEvent.click(buttons[0]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false');
  }, 30_000);
});

describe('home comments rail collapse (wide layout)', () => {
  it('pins the feed navigation and comments panel and scrolls comments internally', async () => {
    resizeTo(1440);
    await renderHome();
    expect(await screen.findByRole('heading', HEADING)).toBeInTheDocument();

    const leftNav = screen.getByRole('complementary', { name: 'Feed navigation' });
    const rail = document.getElementById('home-comments') as HTMLElement;
    const panel = within(rail).getByRole('region', { name: 'Comments' });
    const railInner = rail.firstElementChild as HTMLElement;
    const panelFrame = panel.parentElement as HTMLElement;

    // Both rails stick below the top navigation and are bounded by the
    // viewport height (see `.eh-sticky-rail` in global.css).
    expect(leftNav.className).toContain('eh-sticky-rail');
    expect(leftNav.className).toContain('overflow-y-auto');
    expect(rail.className).toContain('eh-sticky-rail');
    expect(railInner.className).toContain('max-h-[inherit]');
    expect(panelFrame.className).toContain('max-h-[inherit]');
    expect(panelFrame.className).toContain('overflow-hidden');
    expect(panel.className).toContain('min-h-0');
    expect(panel.className).toContain('flex-1');

    // The comment list is its own scroll container so the composer stays
    // reachable at the bottom of the panel.
    const list = panel.querySelector('[data-comments-list="true"]') as HTMLElement;
    expect(list).not.toBeNull();
    expect(list.className).toContain('min-h-0');
    expect(list.className).toContain('flex-1');
    expect(list.className).toContain('overflow-y-auto');
    expect(screen.getByLabelText('Write a comment')).toBeInTheDocument();
  }, 30_000);

  it('collapses, keeps the thread mounted with its draft, and reopens', async () => {
    resizeTo(1440);
    await renderHome();

    // The rail auto-selects the first post and shows its thread.
    expect(await screen.findByRole('heading', HEADING)).toBeInTheDocument();
    const rail = document.getElementById('home-comments');
    expect(rail).not.toBeNull();
    expect(rail).toHaveAttribute('aria-hidden', 'false');

    // Type a draft before collapsing; it must survive the round-trip.
    const input = await screen.findByLabelText('Write a comment');
    await userEvent.type(input, 'see you there');
    expect(input).toHaveValue('see you there');
    // Media nodes stay mounted too, so playback/gallery state is not reset.
    const video = document.querySelector('video');

    const toggle = await screen.findByRole('button', { name: /Hide comments/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(toggle);

    // Collapsed: the column width is removed (not merely transparent)…
    const collapse = await screen.findByRole('button', { name: /Show comments/ });
    expect(collapse).toHaveAttribute('aria-expanded', 'false');
    expect(rail).toHaveAttribute('aria-hidden', 'true');
    expect(rail?.className).toContain('w-0');
    expect(rail?.className).not.toContain('w-[360px]');
    // …while the thread stays mounted so playback and the draft survive.
    // It is hidden from the accessibility tree, so query with `hidden`.
    expect(screen.getByRole('heading', { ...HEADING, hidden: true })).toBeInTheDocument();
    expect(screen.getByLabelText('Write a comment', { selector: 'input' })).toHaveValue(
      'see you there',
    );

    // Reopen restores the rail and the same thread.
    await userEvent.click(collapse);
    await waitFor(() => expect(rail).toHaveAttribute('aria-hidden', 'false'));
    expect(rail?.className).toContain('w-[360px]');
    expect(screen.getByLabelText('Write a comment')).toHaveValue('see you there');
    expect(document.querySelector('video')).toBe(video);
  }, 30_000);

  it('shows the empty state, posts a long comment, and updates the live counts', async () => {
    resizeTo(1440);
    await renderHome();

    const emptyButton = (
      await screen.findAllByRole('button', { name: /^View comments, 0 comments/ })
    )[0];
    await userEvent.click(emptyButton);
    await waitFor(() => expect(emptyButton).toHaveAttribute('aria-pressed', 'true'));

    const rail = document.getElementById('home-comments');
    expect(rail).not.toBeNull();
    const panel = within(rail as HTMLElement);
    expect(panel.getByRole('heading', { name: /^Comments \(0\)/ })).toBeInTheDocument();
    expect(panel.getByText('No comments yet.')).toBeInTheDocument();
    expect(panel.getByText('Be the first to comment.')).toBeInTheDocument();

    const longComment =
      'What a night — the whole crowd stayed on their feet until the last song. '.repeat(6).trim();
    const input = panel.getByLabelText('Write a comment');
    fireEvent.change(input, { target: { value: longComment } });
    await userEvent.click(panel.getByRole('button', { name: 'Post' }));

    expect(await panel.findByText(longComment)).toBeInTheDocument();
    expect(panel.getByRole('heading', { name: /^Comments \(1\)/ })).toBeInTheDocument();
    expect(panel.queryByText('No comments yet.')).not.toBeInTheDocument();
    await waitFor(() => expect(panel.getByLabelText('Write a comment')).toHaveValue(''));
    await waitFor(() =>
      expect(emptyButton).toHaveAttribute('aria-label', 'View comments, 1 comment'),
    );
  }, 30_000);

  it('prevents duplicate submissions while busy and keeps the draft when posting fails', async () => {
    resizeTo(1440);
    await renderHome();
    expect(await screen.findByRole('heading', HEADING)).toBeInTheDocument();

    const input = await screen.findByLabelText('Write a comment');
    await userEvent.type(input, 'Double check');
    let rejectPost!: (error: Error) => void;
    const addComment = vi.spyOn(postService, 'addComment').mockImplementationOnce(
      () =>
        new Promise<void>((_, reject) => {
          rejectPost = reject;
        }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(addComment).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(addComment).toHaveBeenCalledTimes(1);

    rejectPost(new Error('offline'));
    await waitFor(() =>
      expect(screen.getByText(/Could not post your comment: offline/)).toBeInTheDocument(),
    );
    expect(screen.getByLabelText('Write a comment')).toHaveValue('Double check');
    expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled();
    expect(addComment).toHaveBeenCalledTimes(1);
  }, 30_000);
});
