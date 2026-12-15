/**
 * EventHub design tokens — THE single source of truth for colour, type,
 * spacing, radius and elevation.
 *
 * Brand direction: violet is the primary identity colour. The interface sits on
 * a clean white / light-neutral ground, with violet used for actions, active
 * states, emphasis and deliberate brand fields (footer, select hero panels).
 *
 * No raw hex may appear anywhere else in the codebase: components use the
 * Tailwind theme classes generated from this file (see `tailwind.config.ts`)
 * or the CSS custom properties written by `applyCssVariables()` in
 * `theme/cssVars.ts`.
 */

export type RGB = readonly [number, number, number];

/** Parse "#6D28D9" into an RGB triple. */
export function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ] as const;
}

/** Alpha-blend `top` over `bottom` at `alpha` (0..1). */
export function blend(top: string, bottom: string, alpha: number): string {
  const t = hexToRgb(top);
  const b = hexToRgb(bottom);
  const mix = (i: number) => Math.round(t[i] * alpha + b[i] * (1 - alpha));
  return rgbToHex([mix(0), mix(1), mix(2)]);
}

export function rgbToHex(rgb: RGB): string {
  return (
    '#' +
    rgb
      .map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/** color @ alpha over a surface. */
export function tint(color: string, alpha: number, over = COLORS.surface): string {
  return blend(color, over, alpha);
}

// ---------------------------------------------------------------------------
// Core palette
// ---------------------------------------------------------------------------
export const COLORS = {
  /** Brand violet — primary actions, links, selected states, focus */
  primary: '#6D28D9',
  /** Stronger violet for hover/pressed states */
  primaryStrong: '#5B21B6',
  /** Soft violet for subtle brand accents (icons/illustrations), not body text */
  brandViolet: '#8B5CF6',
  /**
   * Light violet for accent *text* on the dark feed. `brandViolet` only reaches
   * 3.5:1 on a `primary/20` chip over the feed surface; this clears 4.5:1.
   */
  brandVioletSoft: '#C4B5FD',

  /** Neon Pink — narrow reserved use only (see RESERVED_ACCENT_USES) */
  accent: '#E84A8A',

  /** Default page background (clean near-white) */
  background: '#FCFAFD',
  /** Cards, sheets, inputs */
  surface: '#FFFFFF',
  /** Subtle sunken surface */
  surfaceMuted: '#F6F4F8',

  /** Body/headings */
  textPrimary: '#1C1822',
  /** Secondary text */
  textMuted: '#625D6B',

  /** Hairlines, dividers */
  border: '#E7E4EB',
  /** Stronger border for inputs on light ground */
  borderStrong: '#D5D0DB',

  /** Confirmed, published, applied */
  success: '#17A862',
  successBg: '#EAF8F1',

  /** Errors, destructive */
  danger: '#DC3A4A',
  dangerBg: '#FDEBEC',

  /** Pending states */
  warning: '#D97706',
  warningBg: '#FEF6E0',

  /** Unselected chips, disabled */
  neutral: '#8A8693',
  neutralBg: '#F3F1F5',

  /** Loading shimmer */
  skeleton: '#ECE9EF',

  /** Pure white + black used only for scrims/overlays on media */
  white: '#FFFFFF',
  black: '#000000',
} as const;

export type ColorName = keyof typeof COLORS;

/**
 * Help-centre surfaces. Editorial pages use flat tints and 1px dividers
 * instead of bordered cards, so these sit apart from `surface`/`border`.
 */
export const HELP = {
  /** violet-tinted banner strip */
  tint: '#F5F0FF',
  /** hover darkening for category tiles */
  tintHover: '#EDE5FF',
  /** near-white tile fill */
  surface: '#FAF7FF',
  /** hairline dividers between list rows */
  divider: '#ECE6F5',
  /** top of the article hero gradient */
  hero: '#F3ECFF',
  /** leading stop of the badge / accent-bar violet gradient */
  badgeFrom: '#7C3AED',
} as const;

/**
 * The ONLY places accent pink may be used (plus the avatar gradient ring):
 *  1. Featured badges
 *  2. Active/filled save (heart/bookmark)
 *  3. Filled star ratings
 *  4. Pinned-message highlight
 *  5. Unread dots
 *  6. Filled "liked" heart on a feed post
 */
export const RESERVED_ACCENT_USES = [
  'featured-badge',
  'filled-save',
  'filled-star-rating',
  'pinned-message',
  'unread-dot',
  'avatar-gradient-ring',
  'liked-heart',
] as const;

// ---------------------------------------------------------------------------
// Derived tokens (computed, never hard-coded)
// ---------------------------------------------------------------------------

/** Very subtle violet-tinted page surface. */
export const backgroundTinted = blend(COLORS.primary, COLORS.surface, 0.04);
/** Slightly stronger tint for selected/hovered surfaces. */
export const canvasTint = blend(COLORS.primary, COLORS.surface, 0.07);

/**
 * Deep brand violet used for deliberate brand fields (footer, select hero
 * panels) — NOT as a default page background.
 */
export const deepViolet = '#2B124F';

/**
 * Immersive media-viewing environment for the social feed. Deliberately
 * near-black with a violet undertone so event media reads as the focus while
 * the rest of the app stays light.
 */
export const FEED = {
  /** Workspace behind the feed, sidebar and comments. */
  canvas: '#16121D',
  /** Post cards and the composer. */
  surface: '#201A29',
  /** Raised inputs / attachment wells inside a post. */
  raised: '#292234',
  /** Hairlines between feed surfaces. */
  border: '#37303F',
  /** Primary text on the dark feed. */
  text: '#F5F2FA',
  /** Secondary text on the dark feed. */
  textMuted: '#A79FB5',
  /** Deepest surround behind event media — near-black, never pure black. */
  stage: '#0B0910',
} as const;

/** Chip / icon-chip / fallback-tile tints. */
export const tints = {
  primary6: blend(COLORS.primary, COLORS.surface, 0.06),
  primary8: blend(COLORS.primary, COLORS.surface, 0.08),
  primary10: blend(COLORS.primary, COLORS.surface, 0.1),
  primary14: blend(COLORS.primary, COLORS.surface, 0.14),
  primary16: blend(COLORS.primary, COLORS.surface, 0.16),
  accent10: blend(COLORS.accent, COLORS.surface, 0.1),
  accent12: blend(COLORS.accent, COLORS.surface, 0.12),
} as const;

// ---------------------------------------------------------------------------
// Spacing (4-pt grid)
// ---------------------------------------------------------------------------
export const SPACING = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

// ---------------------------------------------------------------------------
// Radii
// ---------------------------------------------------------------------------
export const RADIUS = { sm: 8, md: 12, base: 14, lg: 20, pill: 100 } as const;

// ---------------------------------------------------------------------------
// Typography — Plus Jakarta Sans
// ---------------------------------------------------------------------------
export const FONT_FAMILY = "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";

export const TYPOGRAPHY = {
  display: { fontSize: 32, fontWeight: 800, letterSpacing: '-0.4px' },
  title: { fontSize: 22, fontWeight: 700, letterSpacing: '-0.2px' },
  subtitle: { fontSize: 16, fontWeight: 700 },
  body: { fontSize: 14, fontWeight: 500 },
  caption: { fontSize: 12, fontWeight: 500 },
  sectionLabel: { fontSize: 13, fontWeight: 600 },
  button: { fontSize: 14, fontWeight: 700 },
} as const;

// ---------------------------------------------------------------------------
// Elevation — neutral, soft
// ---------------------------------------------------------------------------
export const SHADOW = {
  card: '0 1px 2px rgba(28, 24, 34, 0.04), 0 6px 16px rgba(28, 24, 34, 0.04)',
  popover: '0 8px 24px rgba(28, 24, 34, 0.10), 0 2px 6px rgba(28, 24, 34, 0.04)',
  dark: '0 8px 24px rgba(0, 0, 0, 0.18)',
} as const;

// ---------------------------------------------------------------------------
// Motion (calm — funerals share the app with weddings)
// ---------------------------------------------------------------------------
export const MOTION = {
  durationMs: 220,
  staggerMs: 50,
  /** max slide distance in px */
  slidePx: 6,
} as const;

// ---------------------------------------------------------------------------
// Tailwind theme fragment (consumed by tailwind.config.ts)
// ---------------------------------------------------------------------------
export const tailwindColors: Record<string, string> = {
  primary: COLORS.primary,
  primarystrong: COLORS.primaryStrong,
  brandviolet: COLORS.brandViolet,
  brandvioletsoft: COLORS.brandVioletSoft,
  'primary-6': tints.primary6,
  'primary-8': tints.primary8,
  'primary-10': tints.primary10,
  'primary-14': tints.primary14,
  'primary-16': tints.primary16,
  accent: COLORS.accent,
  'accent-10': tints.accent10,
  'accent-12': tints.accent12,
  background: COLORS.background,
  'background-tinted': backgroundTinted,
  'canvas-tint': canvasTint,
  surface: COLORS.surface,
  surfacemuted: COLORS.surfaceMuted,
  deepviolet: deepViolet,
  textprimary: COLORS.textPrimary,
  textmuted: COLORS.textMuted,
  border: COLORS.border,
  borderstrong: COLORS.borderStrong,
  success: COLORS.success,
  successbg: COLORS.successBg,
  danger: COLORS.danger,
  dangerbg: COLORS.dangerBg,
  warning: COLORS.warning,
  warningbg: COLORS.warningBg,
  neutral: COLORS.neutral,
  neutralbg: COLORS.neutralBg,
  skeleton: COLORS.skeleton,
  feedcanvas: FEED.canvas,
  feedsurface: FEED.surface,
  feedraised: FEED.raised,
  feedborder: FEED.border,
  feedtext: FEED.text,
  feedmuted: FEED.textMuted,
  feedstage: FEED.stage,
  helptint: HELP.tint,
  helptinthover: HELP.tintHover,
  helpsurface: HELP.surface,
  helpdivider: HELP.divider,
};
