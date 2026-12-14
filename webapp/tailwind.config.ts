import type { Config } from 'tailwindcss';
import {
  COLORS,
  RADIUS,
  SHADOW,
  SPACING,
  backgroundTinted,
  canvasTint,
  deepViolet,
  tailwindColors,
} from './src/theme/tokens';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      white: COLORS.white,
      black: COLORS.black,
      ...tailwindColors,
    },
    extend: {
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        display: ['32px', { lineHeight: '38px', fontWeight: '800', letterSpacing: '-0.4px' }],
        title: ['22px', { lineHeight: '28px', fontWeight: '700', letterSpacing: '-0.2px' }],
        subtitle: ['16px', { lineHeight: '22px', fontWeight: '700' }],
        body: ['14px', { lineHeight: '21px', fontWeight: '500' }],
        caption: ['12px', { lineHeight: '17px', fontWeight: '500' }],
        section: ['13px', { lineHeight: '18px', fontWeight: '600' }],
        button: ['14px', { lineHeight: '20px', fontWeight: '700' }],
      },
      spacing: {
        xs: `${SPACING.xs}px`,
        sm: `${SPACING.sm}px`,
        md: `${SPACING.md}px`,
        lg: `${SPACING.lg}px`,
        xl: `${SPACING.xl}px`,
        xxl: `${SPACING.xxl}px`,
      },
      borderRadius: {
        sm: `${RADIUS.sm}px`,
        md: `${RADIUS.md}px`,
        base: `${RADIUS.base}px`,
        lg: `${RADIUS.lg}px`,
        pill: `${RADIUS.pill}px`,
      },
      boxShadow: {
        card: 'var(--eh-shadow-card, 0 1px 2px rgba(28,24,34,0.04), 0 6px 16px rgba(28,24,34,0.04))',
        popover: SHADOW.popover,
        dark: SHADOW.dark,
      },
      backgroundImage: {
        'explore-gradient': `linear-gradient(135deg, ${COLORS.primary} 0%, ${COLORS.brandViolet} 100%)`,
        'profile-duotone': `linear-gradient(135deg, ${COLORS.primary} 0%, ${deepViolet} 60%, ${COLORS.accent} 140%)`,
        'profile-wash': `linear-gradient(to top, rgba(43,18,79,0.30) 0%, rgba(43,18,79,0) 40%)`,
        'feed-scrim': `linear-gradient(to bottom, rgba(28,24,34,0) 0%, rgba(28,24,34,0.82) 100%)`,
        'tinted-page': `linear-gradient(${backgroundTinted}, ${backgroundTinted})`,
        'canvas-tint': `linear-gradient(${canvasTint}, ${canvasTint})`,
        'brand-panel': `linear-gradient(135deg, ${deepViolet} 0%, #3D1A6D 100%)`,
      },
      keyframes: {
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
        fadeup: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        panelin: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        pageenter: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        overlayfade: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        sheetup: {
          '0%': { opacity: '0', transform: 'translateY(14px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        scalein: {
          '0%': { opacity: '0', transform: 'translateY(6px) scale(0.985)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.4s ease-in-out infinite',
        fadeup: 'fadeup 220ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
        panelin: 'panelin 160ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
        pageenter: 'pageenter 180ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
        overlayfade: 'overlayfade 160ms ease-out both',
        sheetup: 'sheetup 200ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
        scalein: 'scalein 180ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
      },
      screens: {
        tablet: '768px',
        desktop: '1024px',
        nav: '1100px',
        compactCreate: '1180px',
        wide: '1280px',
        ultrawide: '1536px',
      },
    },
  },
  plugins: [],
};

export default config;
