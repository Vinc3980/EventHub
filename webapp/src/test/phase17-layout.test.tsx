/**
 * Phase 17 layout contracts:
 *  - landing hero carousel is a full-bleed background layer behind the hero
 *    content (not a side column), with its controls still reachable;
 *  - landing quick filters are centered and wrap cleanly;
 *  - Explore shortcut navigation is independently sticky below the top chrome
 *    with no overflow-clipping ancestor defeating `position: sticky`.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

    // Below desktop the photo sits in a 45vh band above the content; from
    // desktop up it fills the hero as an absolute backdrop layer.
    expect(backdrop.parentElement).toBe(hero);
    expect(backdrop.className).toContain('relative');
    expect(backdrop.className).toContain('h-[45vh]');
    expect(backdrop.className).toContain('desktop:absolute');
    expect(backdrop.className).toContain('desktop:inset-0');
    expect(backdrop.className).toContain('desktop:z-0');
    expect(carousel.className).toContain('h-full');
    expect(carousel.className).not.toMatch(/\baspect-/);

    // Heading, search and auth actions live in a transparent foreground
    // layout shell: a two-zone desktop grid (CSS class) with an empty right
    // zone for the photograph and no clipping/background/border of its own.
    const foreground = heading.closest('div.relative.z-10') as HTMLElement | null;
    expect(foreground).not.toBeNull();
    expect(hero.contains(foreground)).toBe(true);
    expect(foreground?.className).toContain('pointer-events-none');
    expect(foreground?.className).toContain('grid');
    expect(foreground?.className).toContain('eh-hero-foreground');
    expect(foreground?.className).not.toMatch(/(?:^|\s)bg-/);
    expect(foreground?.className).not.toMatch(/(?:^|\s)border(?:\s|$)/);
    expect(foreground?.className).not.toMatch(/(?:^|\s)(?:overflow|backdrop-blur)/);
    expect(foreground?.contains(carousel)).toBe(false);
    expect(within(foreground as HTMLElement).getByRole('search')).toBeInTheDocument();
    expect(within(foreground as HTMLElement).getByRole('button', { name: 'Get started' })).toBeInTheDocument();
    expect(within(foreground as HTMLElement).getByRole('button', { name: 'Log in' })).toBeInTheDocument();

    // Left zone stacks content in normal flow only: no absolutely positioned
    // descendants, no overflow clipping, backdrop-filter, background or border.
    const leftZone = foreground?.firstElementChild as HTMLElement;
    expect(leftZone.className).toContain('pointer-events-auto');
    expect(leftZone.className).toContain('flex-col');
    expect(leftZone.className).toContain('gap-6');
    expect(leftZone.className).toContain('content-center');
    expect(leftZone.className).not.toMatch(/(?:^|\s)bg-/);
    expect(leftZone.className).not.toMatch(/(?:^|\s)border(?:\s|$)/);
    expect(leftZone.className).not.toMatch(/(?:^|\s)overflow-/);
    expect(leftZone.className).not.toMatch(/backdrop-blur/);
    const absoluteClass = /(?:^|\s)absolute(?:\s|$)/;
    for (const node of leftZone.querySelectorAll('*')) {
      expect(node.getAttribute('class') ?? '').not.toMatch(absoluteClass);
    }

    // Headline and paragraph sizing/measure per the hero type rhythm.
    const headline = within(leftZone).getByRole('heading', { level: 1 });
    expect(headline.className).toContain('max-w-[16ch]');
    expect(headline.className).toContain('text-[clamp(2.25rem,4.2vw,3.5rem)]');
    const paragraph = leftZone.querySelector('p') as HTMLElement;
    expect(paragraph.className).toContain('max-w-[46ch]');
    // Groups are separated by 24px and internal pairs by 12px.
    const headlineGroup = headline.parentElement as HTMLElement;
    expect(headlineGroup.className).toContain('gap-3');
    const searchGroup = leftZone.querySelector('[role="search"]')?.parentElement as HTMLElement;
    expect(searchGroup.className).toContain('gap-3');
    const ctaGroup = within(leftZone).getByRole('button', { name: 'Get started' }).parentElement as HTMLElement;
    expect(ctaGroup.className).toContain('gap-3');
    // Compact single-row tiles (~56px tall).
    const tiles = leftZone.lastElementChild as HTMLElement;
    expect(tiles.className).toContain('grid-cols-3');
    expect(tiles.className).toContain('gap-3');
    for (const tile of [...tiles.children]) {
      expect((tile as HTMLElement).className).toContain('h-14');
    }

    // Right zone is an empty placeholder.
    const rightZone = foreground?.lastElementChild as HTMLElement;
    expect(rightZone).not.toBe(leftZone);
    expect(rightZone.getAttribute('aria-hidden')).toBe('true');
    expect(rightZone.textContent).toBe('');
    expect(rightZone.children).toHaveLength(0);

    // The single CSS variable scrim is exposed on desktop only so mobile
    // photos carry no overlay.
    const scrim = hero.querySelector('[style*="var(--hero-scrim)"]') as HTMLElement | null;
    expect(scrim).not.toBeNull();
    expect(scrim?.getAttribute('aria-hidden')).toBe('true');
    expect(scrim?.className).toContain('hidden');
    expect(scrim?.className).toContain('desktop:block');

    // Category chips: first five links plus a "+3 more" popover trigger that
    // reveals Sports, Religious and Other. The row wraps (no desktop scroll).
    const chips = leftZone.querySelector('.eh-hero-chips') as HTMLElement;
    expect(chips.className).not.toContain('overflow-x-auto');
    const chipLinks = within(chips).getAllByRole('link');
    expect(chipLinks).toHaveLength(5);
    for (const chip of chipLinks) {
      expect(chip.className).toContain('border-[rgba(109,40,217,0.12)]');
      expect(chip.className).toContain('bg-surface');
      expect(chip.className).toContain('whitespace-nowrap');
    }
    const moreButton = within(chips).getByRole('button', { name: '+3 more' });
    expect(moreButton).toHaveAttribute('aria-expanded', 'false');
    expect(moreButton).toHaveAttribute('aria-controls', 'hero-more-categories');
    expect(screen.queryByRole('dialog', { name: 'More categories' })).not.toBeInTheDocument();
    fireEvent.click(moreButton);
    expect(moreButton).toHaveAttribute('aria-expanded', 'true');
    const moreDialog = screen.getByRole('dialog', { name: 'More categories' });
    expect(within(moreDialog).getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Sports',
      'Religious',
      'Other',
    ]);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'More categories' })).not.toBeInTheDocument();

    // Active slide gets Ken Burns, full-opacity image with object-cover and
    // right-biased object-position.
    const images = [...carousel.querySelectorAll('img')];
    expect(images[0].className).toContain('object-cover');
    expect(images[0].className).toContain('eh-hero-kenburns');
    expect(images[0].className).not.toMatch(/\bopacity-/);
    expect(images[1].className).not.toContain('eh-hero-kenburns');
    expect(images[0].style.objectPosition).not.toBe('');
    expect(images[0].style.objectPosition).not.toBe('center');

    // Dots are a dark translucent pill; active is a violet pill, inactive are
    // small white dots at 70% opacity. Controls use 12px gaps and 24px edges.
    const dotButton = within(carousel).getByRole('button', { name: /Show image 1/ });
    const dotBar = dotButton.parentElement as HTMLElement;
    expect(dotButton.className).toContain('w-4');
    expect(dotButton.className).toContain('bg-brandviolet');
    const inactiveDot = within(carousel).getByRole('button', { name: /Show image 2/ });
    expect(inactiveDot.className).toContain('w-1.5');
    expect(inactiveDot.className).toContain('bg-white/70');
    expect(dotBar.parentElement?.className).toContain('bg-[rgba(20,10,40,0.38)]');
    expect(dotBar.parentElement?.className).toContain('bottom-6');
    expect(dotBar.parentElement?.className).toContain('left-1/2');
    const controlGroup = within(carousel)
      .getByRole('button', { name: 'Next event image' })
      .closest('.absolute') as HTMLElement;
    expect(controlGroup.className).toContain('bottom-6');
    expect(controlGroup.className).toContain('right-6');
    expect(controlGroup.className).toContain('gap-3');
    for (const label of ['Previous event image', 'Next event image']) {
      const control = within(controlGroup).getByRole('button', { name: label });
      expect(control.className).toContain('bg-surface');
      expect(control.className).not.toContain('backdrop-blur');
    }

    // Controls remain inside the carousel and navigate its slides.
    fireEvent.click(within(carousel).getByRole('button', { name: 'Next event image' }));
    expect(
      screen.getByAltText('Newlyweds walking through confetti after their ceremony'),
    ).toBeInTheDocument();
    expect(
      screen.getByAltText('Newlyweds walking through confetti after their ceremony').className,
    ).toContain('eh-hero-kenburns');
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

describe('hero enhancement CSS tokens', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/theme/global.css'), 'utf8');

  it('defines a single tunable --hero-scrim with a narrow left scrim and bottom vignette', () => {
    const block = css.match(/--hero-scrim:[\s\S]*?;/)?.[0] ?? '';
    expect(block).toContain(
      'linear-gradient(to right, rgba(250, 247, 255, 0.92) 0%, rgba(250, 247, 255, 0.55) 28%, transparent 55%)',
    );
    expect(block).toContain(
      'linear-gradient(to top, rgba(20, 10, 40, 0.25) 0%, transparent 30%)',
    );
  });

  it('animates Ken Burns with transform only and disables it for reduced motion', () => {
    expect(css).toMatch(/\.eh-hero-kenburns\s*\{[^}]*animation:\s*eh-hero-kenburns 8s linear both;/);
    expect(css).toMatch(/@keyframes eh-hero-kenburns\s*\{[^}]*from\s*\{\s*transform:\s*scale\(1\);\s*\}[^}]*to\s*\{\s*transform:\s*scale\(1\.06\);\s*\}/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.eh-hero-kenburns\s*\{\s*animation:\s*none;\s*\}/);
  });

  it('lays out the hero foreground with a min(600px, 48%) column and reserved control band', () => {
    const foreground = css.match(/\.eh-hero-foreground\s*\{[^}]*\}/)?.[0] ?? '';
    expect(foreground).toContain('padding-inline: clamp(24px, 5vw, 72px);');
    expect(foreground).toContain('padding-block: clamp(48px, 6vw, 72px);');
    expect(foreground).toContain('background: transparent;');
    expect(foreground).toContain('border: 0;');
    const desktopBlock = css.match(/@media \(min-width: 1024px\)\s*\{\s*\.eh-hero-foreground\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(desktopBlock).toContain('grid-template-columns: min(600px, 48%) minmax(0, 1fr);');
    expect(desktopBlock).toContain('align-content: center;');
    expect(desktopBlock).toContain('min-height: clamp(560px, 80vh, 760px);');
    expect(desktopBlock).toContain('padding-bottom: max(clamp(48px, 6vw, 72px), 96px);');
    expect(css).not.toMatch(/\.eh-hero-foreground\s*\{[^}]*overflow:\s*hidden/);
  });

  it('wraps hero chips from 640px up and snap-scrolls with a fade mask on phones', () => {
    const base = css.match(/\.eh-hero-chips\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(base).toContain('gap: 8px 10px;');
    expect(base).toContain('overflow-x: auto;');
    expect(base).toContain('scroll-snap-type: x proximity;');
    expect(base).toContain('scrollbar-width: none;');
    expect(base).toContain('mask-image: linear-gradient(to right');
    expect(css).toMatch(/\.eh-hero-chips::-webkit-scrollbar\s*\{[^}]*display:\s*none/);
    const wrapBlock = css.match(/@media \(min-width: 640px\)\s*\{\s*\.eh-hero-chips\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(wrapBlock).toContain('flex-wrap: wrap;');
    expect(wrapBlock).toContain('overflow-x: visible;');
    expect(wrapBlock).toContain('mask-image: none;');
  });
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
