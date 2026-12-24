/**
 * Landing hero carousel: auto-advance, manual navigation, touch swiping,
 * reduced-motion behaviour, image loading attributes and the auth controls
 * that must stay visible alongside the hero visual.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { HeroCarousel, type HeroSlide } from '../components/ui';
import { resetDatabase } from './setup';

const SLIDES: HeroSlide[] = [
  {
    src: '/seed/images/social-live-rap.webp',
    alt: 'A crowd watching a live rap performance',
    eyebrow: 'Concert',
    caption: 'Live concerts',
  },
  {
    src: '/seed/images/wedding-ceremony-confetti.webp',
    alt: 'Newlyweds walking through confetti',
    eyebrow: 'Wedding',
    caption: 'Weddings',
  },
  {
    src: '/seed/images/corporate-conference-audience.webp',
    alt: 'Attendees seated in a conference hall',
    eyebrow: 'Corporate',
    caption: 'Conferences',
  },
];

function carousel() {
  return screen.getByRole('region', { name: /event images/i });
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

/** React derives onPointerEnter/Leave from pointerover/pointerout. */
function firePointer(
  node: Element,
  type: 'pointerover' | 'pointerout',
  pointerType: string,
  relatedTarget: EventTarget | null = null,
) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, relatedTarget });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  fireEvent(node, event);
}

beforeEach(async () => {
  vi.useRealTimers();
  await resetDatabase();
});

describe('landing hero carousel', () => {
  it('eager-loads the first image, lazy-loads the rest and uses local event photos', () => {
    render(<HeroCarousel slides={SLIDES} intervalMs={6000} />);

    const images = [...carousel().querySelectorAll('img')];
    expect(images).toHaveLength(3);
    expect(images[0]).toHaveAttribute('loading', 'eager');
    expect(images[1]).toHaveAttribute('loading', 'lazy');
    expect(images[2]).toHaveAttribute('loading', 'lazy');
    for (const image of images) {
      expect(image.getAttribute('src')).toMatch(/^\/seed\/images\//);
    }
  });

  it('advances automatically after the interval', () => {
    vi.useFakeTimers();
    render(<HeroCarousel slides={SLIDES} intervalMs={6000} />);

    expect(screen.getByAltText('A crowd watching a live rap performance')).toBeInTheDocument();

    advance(5999);
    expect(screen.getByAltText('A crowd watching a live rap performance')).toBeInTheDocument();

    advance(1);
    expect(screen.getByAltText('Newlyweds walking through confetti')).toBeInTheDocument();
  });

  it('uses a 3s default auto-advance interval', () => {
    vi.useFakeTimers();
    render(<HeroCarousel slides={SLIDES} />);

    expect(screen.getByAltText('A crowd watching a live rap performance')).toBeInTheDocument();

    advance(2999);
    expect(screen.getByAltText('A crowd watching a live rap performance')).toBeInTheDocument();

    advance(1);
    expect(screen.getByAltText('Newlyweds walking through confetti')).toBeInTheDocument();
  });

  it('pauses auto-advance while the visitor hovers the carousel with a mouse and resumes on leave', () => {
    vi.useFakeTimers();
    render(<HeroCarousel slides={SLIDES} intervalMs={3000} />);

    firePointer(carousel(), 'pointerover', 'mouse');
    advance(9000);
    expect(screen.getByAltText('A crowd watching a live rap performance')).toBeInTheDocument();

    firePointer(carousel(), 'pointerout', 'mouse');
    advance(2999);
    expect(screen.getByAltText('A crowd watching a live rap performance')).toBeInTheDocument();

    advance(1);
    expect(screen.getByAltText('Newlyweds walking through confetti')).toBeInTheDocument();
  });

  it('ignores touch-emulated hover so mobile auto-advance never sticks', () => {
    vi.useFakeTimers();
    render(<HeroCarousel slides={SLIDES} intervalMs={3000} />);

    firePointer(carousel(), 'pointerover', 'touch');
    advance(3000);
    expect(screen.getByAltText('Newlyweds walking through confetti')).toBeInTheDocument();

    advance(3000);
    expect(screen.getByAltText('Attendees seated in a conference hall')).toBeInTheDocument();
  });

  it('keeps the background hero advancing while the mouse rests over it', () => {
    vi.useFakeTimers();
    render(<HeroCarousel slides={SLIDES} variant="background" intervalMs={3000} />);

    firePointer(carousel(), 'pointerover', 'mouse');
    advance(3000);
    expect(screen.getByAltText('Newlyweds walking through confetti')).toBeInTheDocument();

    advance(3000);
    expect(screen.getByAltText('Attendees seated in a conference hall')).toBeInTheDocument();
  });

  it('keeps auto-advancing after clicking a manual control with a pointer', () => {
    vi.useFakeTimers();
    render(<HeroCarousel slides={SLIDES} intervalMs={3000} />);

    const next = screen.getByRole('button', { name: 'Next event image' });
    fireEvent.pointerDown(next, { pointerType: 'mouse' });
    act(() => next.focus());
    fireEvent.pointerUp(next, { pointerType: 'mouse' });
    fireEvent.click(next);
    expect(screen.getByAltText('Newlyweds walking through confetti')).toBeInTheDocument();

    advance(3000);
    expect(screen.getByAltText('Attendees seated in a conference hall')).toBeInTheDocument();
  });

  it('keeps auto-advancing after a touch tap and emulated hover', () => {
    vi.useFakeTimers();
    render(<HeroCarousel slides={SLIDES} intervalMs={3000} />);

    fireEvent.touchStart(carousel(), { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(carousel(), { changedTouches: [{ clientX: 100, clientY: 102 }] });
    firePointer(carousel(), 'pointerover', 'touch');

    advance(3000);
    expect(screen.getByAltText('Newlyweds walking through confetti')).toBeInTheDocument();
  });

  it('still pauses for keyboard focus and resumes when focus leaves', () => {
    vi.useFakeTimers();
    const originalMatches = Element.prototype.matches;
    const matches = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      if (selector === ':focus-visible') return document.activeElement === this;
      return originalMatches.call(this, selector);
    });
    render(<HeroCarousel slides={SLIDES} intervalMs={3000} />);

    const next = screen.getByRole('button', { name: 'Next event image' });
    act(() => next.focus());
    advance(9000);
    expect(screen.getByAltText('A crowd watching a live rap performance')).toBeInTheDocument();

    act(() => next.blur());
    advance(3000);
    expect(screen.getByAltText('Newlyweds walking through confetti')).toBeInTheDocument();
    matches.mockRestore();
  });

  it('does not pause when focus comes from a touch-compatibility mouse sequence', () => {
    vi.useFakeTimers();
    const originalMatches = Element.prototype.matches;
    const matches = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      // Touch and mouse focus never matches :focus-visible in real browsers.
      if (selector === ':focus-visible') return false;
      return originalMatches.call(this, selector);
    });
    render(<HeroCarousel slides={SLIDES} intervalMs={3000} />);

    // Mobile browsers focus a tapped button via compatibility mousedown after
    // pointerup/touchend, without matching :focus-visible.
    const next = screen.getByRole('button', { name: 'Next event image' });
    fireEvent.touchStart(next, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(next, { changedTouches: [{ clientX: 100, clientY: 102 }] });
    fireEvent.mouseDown(next);
    act(() => next.focus());
    fireEvent.mouseUp(next);
    fireEvent.click(next);
    expect(screen.getByAltText('Newlyweds walking through confetti')).toBeInTheDocument();

    advance(3000);
    expect(screen.getByAltText('Attendees seated in a conference hall')).toBeInTheDocument();
    matches.mockRestore();
  });

  it('supports previous and next arrows with looping', () => {
    vi.useFakeTimers();
    render(<HeroCarousel slides={SLIDES} intervalMs={6000} />);

    fireEvent.click(screen.getByRole('button', { name: 'Next event image' }));
    expect(screen.getByAltText('Newlyweds walking through confetti')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next event image' }));
    expect(screen.getByAltText('Attendees seated in a conference hall')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next event image' }));
    expect(screen.getByAltText('A crowd watching a live rap performance')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Previous event image' }));
    expect(screen.getByAltText('Attendees seated in a conference hall')).toBeInTheDocument();
  });

  it('jumps to a slide through its indicator', () => {
    vi.useFakeTimers();
    render(<HeroCarousel slides={SLIDES} intervalMs={6000} />);

    fireEvent.click(screen.getByRole('button', { name: 'Show image 3: Conferences' }));
    expect(screen.getByAltText('Attendees seated in a conference hall')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show image 3: Conferences' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('swipes to the next and previous slide on touch', () => {
    vi.useFakeTimers();
    render(<HeroCarousel slides={SLIDES} intervalMs={6000} />);

    fireEvent.touchStart(carousel(), { touches: [{ clientX: 300, clientY: 100 }] });
    fireEvent.touchEnd(carousel(), { changedTouches: [{ clientX: 100, clientY: 104 }] });
    expect(screen.getByAltText('Newlyweds walking through confetti')).toBeInTheDocument();

    fireEvent.touchStart(carousel(), { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(carousel(), { changedTouches: [{ clientX: 300, clientY: 102 }] });
    expect(screen.getByAltText('A crowd watching a live rap performance')).toBeInTheDocument();
  });

  it('disables auto-advance under reduced motion but keeps manual navigation', () => {
    vi.useFakeTimers();
    const matchMedia = vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }) as unknown as MediaQueryList);

    render(<HeroCarousel slides={SLIDES} intervalMs={6000} />);

    advance(24_000);
    expect(screen.getByAltText('A crowd watching a live rap performance')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /automatic slideshow/i }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next event image' }));
    expect(screen.getByAltText('Newlyweds walking through confetti')).toBeInTheDocument();

    matchMedia.mockRestore();
  });

  it('keeps the landing heading, search, signup and login visible beside the hero', async () => {
    window.history.pushState({}, '', '/landing');
    render(<App />);

    expect(
      await screen.findByRole(
        'heading',
        { name: /Book, connect, and celebrate/i },
        { timeout: 10_000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('search').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Get started' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument();

    const region = screen.getByRole('region', { name: 'Event experiences on EventHub' });
    expect(within(region).getAllByRole('img').length).toBeGreaterThan(0);
    expect(region.querySelectorAll('img')[0]).toHaveAttribute('loading', 'eager');
  }, 30_000);
});
