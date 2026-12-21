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

    // Heading, search and auth actions live in a separate foreground layer
    // stacked above the backdrop, laid out as a two-zone desktop grid with
    // an empty right zone for the photograph.
    const foreground = heading.closest('div.relative.z-10') as HTMLElement | null;
    expect(foreground).not.toBeNull();
    expect(hero.contains(foreground)).toBe(true);
    expect(foreground?.className).toContain('pointer-events-none');
    expect(foreground?.className).toContain('grid');
    expect(foreground?.className).toContain(
      'desktop:grid-cols-[minmax(0,46%)_minmax(0,1fr)]',
    );
    expect(foreground?.contains(carousel)).toBe(false);
    expect(within(foreground as HTMLElement).getByRole('search')).toBeInTheDocument();
    expect(within(foreground as HTMLElement).getByRole('button', { name: 'Get started' })).toBeInTheDocument();
    expect(within(foreground as HTMLElement).getByRole('button', { name: 'Log in' })).toBeInTheDocument();

    // Left zone stacks content in normal flow only: no absolutely positioned
    // descendants (which is what used to cause overlaps).
    const leftZone = foreground?.firstElementChild as HTMLElement;
    expect(leftZone.className).toContain('pointer-events-auto');
    expect(leftZone.className).toContain('flex-col');
    expect(leftZone.className).toContain('gap-4');
    const absoluteClass = /(?:^|\s)absolute(?:\s|$)/;
    for (const node of leftZone.querySelectorAll('*')) {
      expect(node.getAttribute('class') ?? '').not.toMatch(absoluteClass);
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

    // Category chips stay on one row: first five plus a "+3 more" overflow.
    const chips = leftZone.querySelector('[role="search"] + div') as HTMLElement;
    expect(chips.className).toContain('flex-nowrap');
    expect(chips.className).not.toContain('flex-wrap');
    const chipLinks = within(chips).getAllByRole('link');
    expect(chipLinks).toHaveLength(6);
    expect(chipLinks[5]).toHaveTextContent('+3 more');
    for (const chip of chipLinks) {
      expect(chip.className).toContain('border-[rgba(109,40,217,0.12)]');
      expect(chip.className).toContain('bg-surface');
    }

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
