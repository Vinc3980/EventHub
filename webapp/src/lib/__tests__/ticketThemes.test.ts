import { describe, expect, it } from 'vitest';
import {
  CATEGORY_DEFAULT_PRESET,
  CATEGORY_THEME_NOTES,
  CELEBRATORY_PATTERNS,
  EVENT_CATEGORIES,
  FUNERAL_PATTERNS,
  TICKET_PRESETS,
  bestTextOn,
  categoryFontClass,
  contrastRatio,
  getPresetById,
  isEventCategory,
  normalizeHex,
  presetsForCategory,
  resolveTicketTheme,
} from '../ticketThemes';
import { A4_HEIGHT_MM, A4_WIDTH_MM, PDF_MARGIN_MM, fitTicketImage, ticketPdfFilename } from '../ticketPdf';

describe('ticket themes', () => {
  it('covers every category with a default preset and note', () => {
    expect(EVENT_CATEGORIES).toEqual([
      'wedding',
      'funeral',
      'corporate',
      'social',
      'concert',
      'sports',
      'religious',
      'other',
    ]);
    for (const category of EVENT_CATEGORIES) {
      expect(CATEGORY_DEFAULT_PRESET[category]).toBeTruthy();
      expect(CATEGORY_THEME_NOTES[category]).toBeTruthy();
      const preset = getPresetById(CATEGORY_DEFAULT_PRESET[category]);
      expect(preset).toBeTruthy();
      expect(resolveTicketTheme(category).presetId).toBe(CATEGORY_DEFAULT_PRESET[category]);
    }
    expect(isEventCategory('concert')).toBe(true);
    expect(isEventCategory('party')).toBe(false);
  });

  it('resolves distinct category defaults matching the brief', () => {
    const social = resolveTicketTheme('social');
    expect(social.layout).toBeTruthy();
    expect(social.primary).not.toBe(resolveTicketTheme('funeral').primary);
    // Social/party energy uses warm colours.
    expect(social.accent).toBeTruthy();

    const funeral = resolveTicketTheme('funeral');
    expect(funeral.solemn).toBe(true);
    expect(FUNERAL_PATTERNS).toContain(funeral.pattern);
    // Restrained charcoal/monochrome palette.
    expect(funeral.primary).not.toBe(funeral.accent);

    const concert = resolveTicketTheme('concert');
    expect(concert.pattern).toBe('music');
    expect(concert.solemn).toBe(false);

    const wedding = resolveTicketTheme('wedding');
    expect(wedding.layout).toBe('elegant');
    expect(categoryFontClass('wedding')).toContain('font-serif');

    const corporate = resolveTicketTheme('corporate');
    expect(corporate.pattern).not.toBe('confetti');

    const sports = resolveTicketTheme('sports');
    expect(sports.pattern).toBe('sport');
    expect(sports.solemn).toBe(false);

    const religious = resolveTicketTheme('religious');
    expect(religious.solemn).toBe(false);
    expect(religious.pattern).not.toBe('confetti');

    const other = resolveTicketTheme('other');
    expect(other.presetId).toBe('neutral-slate');

    for (const category of EVENT_CATEGORIES) {
      const theme = resolveTicketTheme(category);
      // Every default keeps body text readable (>= 4.5:1) and header text readable.
      expect(contrastRatio(theme.text, theme.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(theme.onPrimary, theme.primary)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(theme.onSecondary, theme.secondary)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('never allows celebratory graphics on funeral tickets', () => {
    for (const pattern of CELEBRATORY_PATTERNS) {
      const theme = resolveTicketTheme('funeral', { pattern });
      expect(theme.pattern).toBe('memorial');
    }
    const explicit = resolveTicketTheme('funeral', { pattern: 'memorial', layout: 'minimal' });
    expect(explicit.pattern).toBe('memorial');
    expect(explicit.layout).toBe('minimal');
    // Non-funeral events can still pick celebratory patterns.
    expect(resolveTicketTheme('social', { pattern: 'confetti' }).pattern).toBe('confetti');
  });

  it('applies organizer colour, pattern, layout, logo and background customizations', () => {
    const theme = resolveTicketTheme('other', {
      primaryColor: '#112233',
      secondaryColor: '#445566',
      backgroundColor: '#fafafa',
      backgroundImageUrl: 'https://example.test/bg.jpg',
      eventLogoUrl: 'data:image/png;base64,AAA',
      organizerLogoUrl: '/seed/images/org.png',
      pattern: 'rays',
      layout: 'split',
    });
    expect(theme.primary).toBe('#112233');
    expect(theme.secondary).toBe('#445566');
    expect(theme.background).toBe('#FAFAFA');
    expect(theme.backgroundImageUrl).toBe('https://example.test/bg.jpg');
    expect(theme.eventLogoUrl).toBe('data:image/png;base64,AAA');
    expect(theme.organizerLogoUrl).toBe('/seed/images/org.png');
    expect(theme.pattern).toBe('rays');
    expect(theme.layout).toBe('split');
    // Invalid colours fall back to the preset, never to invisible text.
    const invalid = resolveTicketTheme('other', {
      primaryColor: 'red',
      backgroundColor: '#000000',
      backgroundImageUrl: 'javascript:alert(1)',
    });
    expect(invalid.primary).toBe(getPresetById('neutral-slate')?.primary);
    expect(invalid.backgroundImageUrl).toBe('');
    expect(invalid.text).toBe('#FFFFFF');
    expect(contrastRatio(invalid.text, invalid.background)).toBeGreaterThanOrEqual(4.5);
  });

  it('offers category-specific presets plus universal presets', () => {
    expect(TICKET_PRESETS.some((preset) => preset.category === 'universal')).toBe(true);
    for (const category of EVENT_CATEGORIES) {
      const presets = presetsForCategory(category);
      expect(presets.some((preset) => preset.category === category)).toBe(true);
      expect(presets.some((preset) => preset.category === 'universal')).toBe(true);
      const own = presets.filter((preset) => preset.category === category);
      expect(own.length).toBeGreaterThan(0);
      // Specific presets come first so the picker highlights category options.
      expect(presets.slice(0, own.length).every((preset) => preset.category === category)).toBe(true);
    }
  });

  it('exposes colour helpers used for contrast safety', () => {
    expect(normalizeHex(' #abcdef ')).toBe('#ABCDEF');
    expect(normalizeHex('nope')).toBeNull();
    expect(bestTextOn('#000000')).toBe('#FFFFFF');
    expect(bestTextOn('#FFFFFF')).toBe('#111827');
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
  });

  it('maps event categories to the right typography personality', () => {
    expect(categoryFontClass('funeral')).toContain('font-serif');
    expect(categoryFontClass('corporate')).toContain('font-serif');
    expect(categoryFontClass('concert')).toBe('');
    expect(categoryFontClass('sports')).toBe('');
  });
});

describe('ticket PDF helpers', () => {
  it('fits wide and tall ticket captures inside A4 margins without distortion', () => {
    const landscape = fitTicketImage(1600, 800);
    expect(landscape.width).toBeLessThanOrEqual(A4_WIDTH_MM - PDF_MARGIN_MM * 2 + 0.001);
    expect(landscape.height).toBeLessThanOrEqual(A4_HEIGHT_MM - PDF_MARGIN_MM * 2 + 0.001);
    expect(landscape.x).toBeGreaterThanOrEqual(PDF_MARGIN_MM);
    expect(landscape.y).toBeGreaterThanOrEqual(PDF_MARGIN_MM);
    expect(landscape.width / landscape.height).toBeCloseTo(2, 5);
    // Wide image fills the content width.
    expect(landscape.width).toBeCloseTo(A4_WIDTH_MM - PDF_MARGIN_MM * 2, 5);

    const portrait = fitTicketImage(800, 2400);
    expect(portrait.height).toBeCloseTo(A4_HEIGHT_MM - PDF_MARGIN_MM * 2, 5);
    expect(portrait.width).toBeCloseTo(portrait.height * (800 / 2400), 5);
    expect(portrait.x).toBeGreaterThanOrEqual(PDF_MARGIN_MM);
    expect(portrait.x + portrait.width).toBeLessThanOrEqual(A4_WIDTH_MM - PDF_MARGIN_MM + 0.001);
  });

  it('handles degenerate dimensions safely and supports custom page sizes', () => {
    const zero = fitTicketImage(0, 0);
    expect(zero.width).toBe(A4_WIDTH_MM - PDF_MARGIN_MM * 2);
    expect(zero.height).toBe(A4_HEIGHT_MM - PDF_MARGIN_MM * 2);
    const custom = fitTicketImage(100, 100, 100, 100, 5);
    expect(custom.width).toBe(90);
    expect(custom.height).toBe(90);
    expect(custom.x).toBe(5);
    expect(custom.y).toBe(5);
  });

  it('builds safe PDF filenames', () => {
    expect(ticketPdfFilename('Ama & Kofi: The Wedding!', 'bkg-123')).toBe(
      'eventhub-tickets-ama-kofi-the-wedding-bkg-123.pdf',
    );
    expect(ticketPdfFilename('', '')).toBe('eventhub-tickets-event.pdf');
    expect(ticketPdfFilename(undefined, 'bkg/../x')).toBe('eventhub-tickets-event-bkgx.pdf');
  });
});
