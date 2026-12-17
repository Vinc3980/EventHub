/**
 * Dynamic ticket theming.
 *
 * Every event category has a considered default look (colours, pattern,
 * layout). Organizers can pick a preset and layer their own colours, images,
 * logos, pattern and layout on top; the resolver keeps all text readable by
 * computing contrast-safe ink colours and dimming background imagery.
 */
import type {
  EventCategory,
  TicketLayout,
  TicketPattern,
  TicketThemeCustomization,
} from '../models';

export interface TicketPreset {
  id: string;
  name: string;
  /** Category this preset is tuned for; `'universal'` works everywhere. */
  category: EventCategory | 'universal';
  description: string;
  primary: string;
  secondary: string;
  background: string;
  accent: string;
  pattern: TicketPattern;
  layout: TicketLayout;
}

export interface ResolvedTicketTheme {
  category: EventCategory;
  presetId: string;
  presetName: string;
  primary: string;
  secondary: string;
  background: string;
  accent: string;
  text: string;
  textMuted: string;
  onPrimary: string;
  onSecondary: string;
  onAccent: string;
  soft: string;
  border: string;
  pattern: TicketPattern;
  layout: TicketLayout;
  backgroundImageUrl: string;
  eventLogoUrl: string;
  organizerLogoUrl: string;
  /** True when the category is a restrained/solemn context. */
  solemn: boolean;
}

export const EVENT_CATEGORIES: EventCategory[] = [
  'wedding',
  'funeral',
  'corporate',
  'social',
  'concert',
  'sports',
  'religious',
  'other',
];

export const TICKET_LAYOUT_OPTIONS: { id: TicketLayout; label: string; hint: string }[] = [
  { id: 'classic', label: 'Classic', hint: 'Balanced header, details and QR stub.' },
  { id: 'split', label: 'Split', hint: 'Colour panel on the left, details and QR on the right.' },
  { id: 'minimal', label: 'Minimal', hint: 'Quiet typography with plenty of whitespace.' },
  { id: 'bold', label: 'Bold', hint: 'High-impact colour block and oversized title.' },
  { id: 'elegant', label: 'Elegant', hint: 'Refined frame and serif-inspired headings.' },
];

export const TICKET_PATTERN_OPTIONS: { id: TicketPattern; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'confetti', label: 'Confetti' },
  { id: 'music', label: 'Music notes' },
  { id: 'grid', label: 'Grid' },
  { id: 'sport', label: 'Sport stripes' },
  { id: 'floral', label: 'Floral' },
  { id: 'rays', label: 'Sun rays' },
  { id: 'memorial', label: 'Memorial lines' },
  { id: 'dots', label: 'Dots' },
  { id: 'geometric', label: 'Geometric' },
];

const CELEBRATORY_PATTERNS: TicketPattern[] = ['confetti', 'music', 'sport', 'rays', 'floral'];
export const FUNERAL_PATTERNS: TicketPattern[] = ['none', 'memorial', 'grid', 'dots', 'geometric'];

export const TICKET_PRESETS: TicketPreset[] = [
  // ---- universal ----------------------------------------------------------
  {
    id: 'royal-violet',
    name: 'EventHub Royal',
    category: 'universal',
    description: 'Signature violet with a warm gold accent.',
    primary: '#6D28D9',
    secondary: '#4C1D95',
    background: '#FFFFFF',
    accent: '#F59E0B',
    pattern: 'geometric',
    layout: 'classic',
  },
  {
    id: 'midnight-gold',
    name: 'Midnight Gold',
    category: 'universal',
    description: 'Deep navy and restrained gold for a formal feel.',
    primary: '#0F172A',
    secondary: '#1E293B',
    background: '#FFFFFF',
    accent: '#C7A44B',
    pattern: 'grid',
    layout: 'elegant',
  },
  {
    id: 'clean-minimal',
    name: 'Clean Minimal',
    category: 'universal',
    description: 'Neutral and airy — lets the event details speak.',
    primary: '#111827',
    secondary: '#6B7280',
    background: '#FFFFFF',
    accent: '#6D28D9',
    pattern: 'none',
    layout: 'minimal',
  },
  {
    id: 'bold-contrast',
    name: 'Bold Contrast',
    category: 'universal',
    description: 'Strong dark type with an energetic accent.',
    primary: '#111827',
    secondary: '#F97316',
    background: '#FFF7ED',
    accent: '#FACC15',
    pattern: 'rays',
    layout: 'bold',
  },

  // ---- social / parties ---------------------------------------------------
  {
    id: 'party-amber',
    name: 'Amber Party',
    category: 'social',
    description: 'Orange, amber and charcoal for a lively night out.',
    primary: '#EA580C',
    secondary: '#B45309',
    background: '#1C1917',
    accent: '#FBBF24',
    pattern: 'confetti',
    layout: 'bold',
  },
  {
    id: 'social-sunset',
    name: 'Sunset Social',
    category: 'social',
    description: 'Warm orange-to-pink gradient energy.',
    primary: '#F97316',
    secondary: '#DB2777',
    background: '#FFF7ED',
    accent: '#F59E0B',
    pattern: 'dots',
    layout: 'split',
  },

  // ---- funerals / memorials ----------------------------------------------
  {
    id: 'memorial-charcoal',
    name: 'Memorial Charcoal',
    category: 'funeral',
    description: 'Black, charcoal and muted grey — quiet and respectful.',
    primary: '#1F2937',
    secondary: '#111827',
    background: '#F8FAFC',
    accent: '#9CA3AF',
    pattern: 'memorial',
    layout: 'elegant',
  },
  {
    id: 'memorial-slate',
    name: 'Memorial Slate',
    category: 'funeral',
    description: 'Sober slate tones with minimal ornament.',
    primary: '#334155',
    secondary: '#1E293B',
    background: '#FFFFFF',
    accent: '#94A3B8',
    pattern: 'none',
    layout: 'minimal',
  },

  // ---- concerts / music ---------------------------------------------------
  {
    id: 'concert-violet',
    name: 'Violet Stage',
    category: 'concert',
    description: 'Deep violet and red stage lighting with music motifs.',
    primary: '#7C3AED',
    secondary: '#DB2777',
    background: '#140B2D',
    accent: '#A78BFA',
    pattern: 'music',
    layout: 'bold',
  },
  {
    id: 'concert-red',
    name: 'Red Encore',
    category: 'concert',
    description: 'Dark room, crimson spotlights and pink accents.',
    primary: '#DC2626',
    secondary: '#4C1D95',
    background: '#0B0614',
    accent: '#F472B6',
    pattern: 'music',
    layout: 'split',
  },

  // ---- corporate ----------------------------------------------------------
  {
    id: 'corporate-navy',
    name: 'Corporate Navy',
    category: 'corporate',
    description: 'Professional navy and violet with restrained gold.',
    primary: '#1E3A8A',
    secondary: '#4C1D95',
    background: '#FFFFFF',
    accent: '#C7A44B',
    pattern: 'grid',
    layout: 'classic',
  },
  {
    id: 'corporate-violet',
    name: 'Executive Violet',
    category: 'corporate',
    description: 'Clean violet corporate identity with soft grey panels.',
    primary: '#4C1D95',
    secondary: '#1E3A8A',
    background: '#F8FAFC',
    accent: '#D4AF37',
    pattern: 'geometric',
    layout: 'minimal',
  },

  // ---- sports -------------------------------------------------------------
  {
    id: 'sports-energy',
    name: 'Stadium Energy',
    category: 'sports',
    description: 'Energetic teal, orange and yellow diagonal stripes.',
    primary: '#0F766E',
    secondary: '#F97316',
    background: '#063B36',
    accent: '#FDE047',
    pattern: 'sport',
    layout: 'bold',
  },
  {
    id: 'sports-fiery',
    name: 'Match Day',
    category: 'sports',
    description: 'Bold red and black with sport graphics.',
    primary: '#DC2626',
    secondary: '#111827',
    background: '#1F2937',
    accent: '#FBBF24',
    pattern: 'sport',
    layout: 'split',
  },

  // ---- weddings / formal --------------------------------------------------
  {
    id: 'wedding-elegant',
    name: 'Romantic Bloom',
    category: 'wedding',
    description: 'Elegant violet and rose with subtle floral motifs.',
    primary: '#7C3AED',
    secondary: '#9D174D',
    background: '#FFFBF5',
    accent: '#C08497',
    pattern: 'floral',
    layout: 'elegant',
  },
  {
    id: 'wedding-ivory',
    name: 'Ivory & Gold',
    category: 'wedding',
    description: 'Warm ivory, deep plum and soft gold.',
    primary: '#4C1D95',
    secondary: '#831843',
    background: '#FFF7ED',
    accent: '#D4AF37',
    pattern: 'floral',
    layout: 'classic',
  },

  // ---- religious ----------------------------------------------------------
  {
    id: 'religious-serene',
    name: 'Serene Blue',
    category: 'religious',
    description: 'Clean, respectful blue and teal with minimal ornament.',
    primary: '#1E3A5F',
    secondary: '#0F766E',
    background: '#F8FAFC',
    accent: '#D4AF37',
    pattern: 'none',
    layout: 'classic',
  },
  {
    id: 'religious-gold',
    name: 'Sanctuary Gold',
    category: 'religious',
    description: 'Dignified slate with soft gold detailing.',
    primary: '#1E293B',
    secondary: '#334155',
    background: '#FFFFFF',
    accent: '#C7A44B',
    pattern: 'geometric',
    layout: 'elegant',
  },

  // ---- other --------------------------------------------------------------
  {
    id: 'neutral-slate',
    name: 'Neutral Slate',
    category: 'other',
    description: 'A versatile neutral starting point you can customize.',
    primary: '#475569',
    secondary: '#1E293B',
    background: '#FFFFFF',
    accent: '#6D28D9',
    pattern: 'none',
    layout: 'classic',
  },
];

export const CATEGORY_DEFAULT_PRESET: Record<EventCategory, string> = {
  wedding: 'wedding-elegant',
  funeral: 'memorial-charcoal',
  corporate: 'corporate-navy',
  social: 'party-amber',
  concert: 'concert-violet',
  sports: 'sports-energy',
  religious: 'religious-serene',
  other: 'neutral-slate',
};

export const CATEGORY_THEME_NOTES: Record<EventCategory, string> = {
  wedding: 'Elegant tones with soft floral detailing.',
  funeral: 'Restrained charcoal tones; celebratory graphics are disabled.',
  corporate: 'Professional navy/violet with restrained gold.',
  social: 'Energetic orange, amber and dark tones.',
  concert: 'Dark stage palette with violet, red and music motifs.',
  sports: 'Bold, high-energy graphic identity.',
  religious: 'Clean, respectful colours with quiet detail.',
  other: 'Neutral base — customize freely.',
};

export function isEventCategory(value: unknown): value is EventCategory {
  return typeof value === 'string' && (EVENT_CATEGORIES as string[]).includes(value);
}

export function presetsForCategory(category: EventCategory | string | undefined): TicketPreset[] {
  const cat = isEventCategory(category) ? category : 'other';
  const specific = TICKET_PRESETS.filter((preset) => preset.category === cat);
  const universal = TICKET_PRESETS.filter((preset) => preset.category === 'universal');
  return [...specific, ...universal];
}

export function getPresetById(presetId: string | undefined): TicketPreset | undefined {
  if (!presetId) return undefined;
  return TICKET_PRESETS.find((preset) => preset.id === presetId);
}

// ---------------------------------------------------------------------------
// Colour maths
// ---------------------------------------------------------------------------

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_RE.test(value.trim());
}

export function normalizeHex(value: string | undefined | null): string | null {
  if (!isValidHexColor(value)) return null;
  return value.trim().toUpperCase();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = isValidHexColor(hex) ? hex.slice(1) : '000000';
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

/** Mix two colours: t = 0 returns `a`, t = 1 returns `b`. */
export function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const clamped = Math.max(0, Math.min(1, t));
  return rgbToHex(
    ca.r + (cb.r - ca.r) * clamped,
    ca.g + (cb.g - ca.g) * clamped,
    ca.b + (cb.b - ca.b) * clamped,
  );
}

export function rgbaFromHex(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const channel = (value: number): number => {
    const srgb = value / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Pick whichever of two candidate inks reads more clearly on `background`. */
export function bestTextOn(background: string, dark = '#111827', light = '#FFFFFF'): string {
  return contrastRatio(background, dark) >= contrastRatio(background, light) ? dark : light;
}

export function isDarkColor(hex: string): boolean {
  return relativeLuminance(hex) < 0.4;
}

// ---------------------------------------------------------------------------
// Resolver
// ---------------------------------------------------------------------------

function validUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (trimmed.length === 0) return '';
  // Allow http(s), data URLs, blob URLs and local/relative assets.
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  return '';
}

export function resolveTicketTheme(
  category: EventCategory | string | undefined,
  customization?: TicketThemeCustomization | null,
): ResolvedTicketTheme {
  const cat: EventCategory = isEventCategory(category) ? category : 'other';
  const custom = customization ?? {};

  const chosenPreset =
    (custom.presetId ? getPresetById(custom.presetId) : undefined) ??
    getPresetById(CATEGORY_DEFAULT_PRESET[cat]) ??
    (TICKET_PRESETS[0] as TicketPreset);

  const primary = normalizeHex(custom.primaryColor) ?? chosenPreset.primary;
  const secondary = normalizeHex(custom.secondaryColor) ?? chosenPreset.secondary;
  const background = normalizeHex(custom.backgroundColor) ?? chosenPreset.background;
  const accent = chosenPreset.accent;

  let pattern: TicketPattern = custom.pattern ?? chosenPreset.pattern;
  const layout: TicketLayout = custom.layout ?? chosenPreset.layout;

  // Solemn contexts never render celebratory graphics, even if requested.
  if (cat === 'funeral' && !FUNERAL_PATTERNS.includes(pattern)) {
    pattern = 'memorial';
  }

  const darkBg = isDarkColor(background);
  const text = bestTextOn(background, '#15121F', '#FFFFFF');
  const textMuted = darkBg
    ? mixHex('#FFFFFF', background, 0.32)
    : mixHex('#15121F', background, 0.36);
  const onPrimary = bestTextOn(primary, '#111827', '#FFFFFF');
  const onSecondary = bestTextOn(secondary, '#111827', '#FFFFFF');
  const onAccent = bestTextOn(accent, '#111827', '#FFFFFF');
  const soft = mixHex(primary, background, 0.88);
  const border = mixHex(primary, background, 0.72);

  return {
    category: cat,
    presetId: chosenPreset.id,
    presetName: chosenPreset.name,
    primary,
    secondary,
    background,
    accent,
    text,
    textMuted,
    onPrimary,
    onSecondary,
    onAccent,
    soft,
    border,
    pattern,
    layout,
    backgroundImageUrl: validUrl(custom.backgroundImageUrl),
    eventLogoUrl: validUrl(custom.eventLogoUrl),
    organizerLogoUrl: validUrl(custom.organizerLogoUrl),
    solemn: cat === 'funeral',
  };
}

/** Typography personality per category (subtle). */
export function categoryFontClass(category: EventCategory): string {
  switch (category) {
    case 'wedding':
    case 'funeral':
    case 'religious':
    case 'corporate':
      return 'font-serif tracking-tight';
    default:
      return '';
  }
}

export { CELEBRATORY_PATTERNS };
