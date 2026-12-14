/**
 * Shared motion vocabulary for the help centre.
 *
 * Every help page pulls its timing from here so the three routes feel like one
 * product. All animations are transform/opacity only, and every helper accepts
 * the `useReducedMotion()` result and collapses to a static render when the
 * visitor asks for less motion.
 */
import type { Variants } from 'framer-motion';

/** Shared easing — a soft, confident ease-out. */
export const HELP_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Page transition duration (seconds). */
export const HELP_PAGE_DURATION = 0.22;

/** Entrance: fade up 12px. */
export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.34, ease: HELP_EASE } },
};

/** Entrance for compact surfaces such as dropdown rows: fade up 4px. */
export const fadeIn: Variants = {
  hidden: { opacity: 0, y: 4 },
  show: { opacity: 1, y: 0, transition: { duration: 0.2, ease: HELP_EASE } },
};

/** Parent orchestration for a page or list entrance. */
export const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } },
};

/** Tighter stagger for the search dropdown. */
export const quickStagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.03 } },
};

/** Chevron slides 4px right while its row is hovered. */
export const chevronNudge: Variants = {
  rest: { x: 0 },
  hover: { x: 4, transition: { duration: 0.18, ease: HELP_EASE } },
  tap: { x: 4 },
};

/** Back-link arrow nudges 3px left while hovered. */
export const arrowBackNudge: Variants = {
  rest: { x: 0 },
  hover: { x: -3, transition: { duration: 0.18, ease: HELP_EASE } },
};

/** Fade-up entrance. Static when the visitor prefers reduced motion. */
export function enter(reduced: boolean | null, variants: Variants = fadeUp) {
  return reduced
    ? { initial: false as const }
    : { variants, initial: 'hidden' as const, animate: 'show' as const };
}

/** Fade-up once, when scrolled into view. Static under reduced motion. */
export function inView(reduced: boolean | null, variants: Variants = fadeUp) {
  return reduced
    ? { initial: false as const }
    : {
        variants,
        initial: 'hidden' as const,
        whileInView: 'show' as const,
        viewport: { once: true, margin: '-60px' },
      };
}

/** Primary buttons lift 1px and press in. */
export function buttonMotion(reduced: boolean | null) {
  return reduced ? {} : { whileHover: { y: -1 }, whileTap: { scale: 0.97 } };
}

/** Whole-row press feedback. */
export function rowMotion(reduced: boolean | null) {
  return reduced ? {} : { whileTap: { scale: 0.99 } };
}
