/**
 * Phase 17 layout contracts:
 *  - landing hero carousel is a full-bleed background layer behind the hero
 *    content (not a side column), with its controls still reachable;
 *  - landing quick filters are centered and wrap cleanly;
 *  - Explore shortcut navigation is independently sticky below the top chrome
 *    with no overflow-clipping ancestor defeating `position: sticky`.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import { resetDatabase } from './setup';

beforeEach(async () => {
  await resetDatabase();
});

describe('landing hero background carousel', () => {
  it('places the carousel in an absolute backdrop layer behind the hero content', async () => {
    window.history.pushState({}, '', '/landing');
    render(<App />);

    const heading = await screen.findByRole(
      'heading',
      { name: /Book, connect, and celebrate/i },
      { timeout: 10_000 },
    );

    const hero = screen.getByRole('region', { name: 'EventHub introduction' });
    const carousel = screen.getByRole('region', { name: 'Event experiences on EventHub' });
    const backdrop = carousel.parentElement as HTMLElement;

    // The carousel fills the hero backdrop layer rather than a grid column.
    expect(backdrop.parentElement).toBe(hero);
    expect(backdrop.className).toContain('absolute');
    expect(backdrop.className).toContain('inset-0');
    expect(backdrop.className).toContain('z-0');
    expect(carousel.className).toContain('h-full');
    expect(carousel.className).not.toMatch(/\baspect-/);

    // Heading, search and auth actions live in a separate foreground layer
    // stacked above the backdrop.
    const foreground = heading.closest('div.relative.z-10') as HTMLElement | null;
    expect(foreground).not.toBeNull();
    expect(hero.contains(foreground)).toBe(true);
    expect(foreground?.className).toContain('pointer-events-none');
    expect(foreground?.contains(carousel)).toBe(false);
    expect(within(foreground as HTMLElement).getByRole('search')).toBeInTheDocument();
    expect(within(foreground as HTMLElement).getByRole('button', { name: 'Get started' })).toBeInTheDocument();
    expect(within(foreground as HTMLElement).getByRole('button', { name: 'Log in' })).toBeInTheDocument();

    // Controls remain inside the carousel and navigate its slides.
    fireEvent.click(within(carousel).getByRole('button', { name: 'Next event image' }));
    expect(
      screen.getByAltText('Newlyweds walking through confetti after their ceremony'),
    ).toBeInTheDocument();
  }, 30_000);

  it('centers the landing event filters and keeps every pill', async () => {
    window.history.pushState({}, '', '/landing');
    render(<App />);

    expect(
      await screen.findByRole('heading', { name: /Book, connect, and celebrate/i }, { timeout: 10_000 }),
    ).toBeInTheDocument();

    const filters = screen.getByRole('region', { name: 'Event filters' });
    const row = filters.firstElementChild as HTMLElement;
    expect(row.className).toContain('flex');
    expect(row.className).toContain('flex-wrap');
    expect(row.className).toContain('items-center');
    expect(row.className).toContain('justify-center');
    expect(row.className).toContain('gap-2');
    expect(row.className).not.toContain('-mx-');
    expect(row.className).not.toContain('overflow-x-auto');

    const labels = [
      'This weekend',
      'Free events',
      'Featured',
      'Weddings',
      'Corporate',
      'Near me',
    ];
    for (const label of labels) {
      const link = within(row).getByRole('link', { name: label });
      expect(link.className).toContain('h-10');
      expect(link.className).toContain('rounded-pill');
      expect(link.querySelector('svg')).not.toBeNull();
    }
    expect(within(row).getAllByRole('link')).toHaveLength(labels.length);
  }, 30_000);
});

describe('explore shortcut navigation', () => {
  it('sticks below the top navigation with no clipping ancestor', async () => {
    window.history.pushState({}, '', '/explore');
    render(<App />);

    const nav = await screen.findByRole(
      'navigation',
      { name: 'Explore shortcuts' },
      { timeout: 10_000 },
    );
    const bar = nav.parentElement as HTMLElement;
    expect(bar.className).toContain('sticky');
    expect(bar.className).toContain('top-[var(--navbar-height)]');
    expect(bar.className).toContain('z-30');
    expect(bar.className).not.toContain('tablet:top-[72px]');
    expect(nav.className).toContain('overflow-x-auto');

    // Sticky positioning resolves against the viewport unless an ancestor
    // establishes a scroll container or clip boundary that blocks it.
    const clipping = /(?:^|\s)(?:overflow|overflow-[xy])-(?:hidden|auto|scroll|clip)(?:\s|$)/;
    let node: HTMLElement | null = bar.parentElement;
    while (node && node !== document.body) {
      expect(node.className).not.toMatch(clipping);
      node = node.parentElement;
    }
  }, 30_000);
});
