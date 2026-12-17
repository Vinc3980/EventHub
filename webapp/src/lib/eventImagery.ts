import { assetUrl } from './asset';
import type { EventCategory } from '../models';

/**
 * Central category-based event imagery mapping.
 *
 * Priority (always): organizer-uploaded cover image > category default image.
 * All defaults are local assets (public/seed/images, no hotlinked remote images).
 */

const CATEGORY_COVERS: Record<EventCategory, string[]> = {
  wedding: [
    '/seed/images/wedding-couple-lakeside.webp',
    '/seed/images/wedding-ceremony-confetti.webp',
    '/seed/images/wedding-banquet-hall.webp',
    '/seed/images/wedding-couple-veil.webp',
  ],
  funeral: ['/seed/images/funeral-candles.webp', '/seed/images/funeral-church-night.webp'],
  corporate: [
    '/seed/images/corporate-conference-audience.webp',
    '/seed/images/corporate-seminar-room.webp',
    '/seed/images/corporate-conference-seated.webp',
    '/seed/images/corporate-team-celebration.webp',
  ],
  social: [
    '/seed/images/social-party-group.webp',
    '/seed/images/social-live-rap.webp',
    '/seed/images/social-birthday-cake.webp',
    '/seed/images/social-birthday-party.webp',
  ],
  concert: [
    '/seed/images/social-live-rap.webp',
    '/seed/images/social-mic-night.webp',
    '/seed/images/social-party-group.webp',
  ],
  sports: [
    '/seed/images/social-party-group.webp',
    '/seed/images/corporate-team-celebration.webp',
  ],
  religious: [
    '/seed/images/wedding-ceremony-gazebo.webp',
    '/seed/images/funeral-candles.webp',
    '/seed/images/corporate-venue-hall.webp',
  ],
  other: [
    '/seed/images/social-party-group.webp',
    '/seed/images/corporate-seminar-room.webp',
  ],
};

const GENERIC_FALLBACK = '/seed/images/social-party-group.webp';

export function defaultCoverForCategory(category: string): string {
  const list = CATEGORY_COVERS[category as EventCategory];
  return assetUrl((list && list[0]) || GENERIC_FALLBACK);
}

export function coverCandidatesForCategory(category: string): string[] {
  const list = CATEGORY_COVERS[category as EventCategory] ?? [GENERIC_FALLBACK];
  return list.map((p) => assetUrl(p));
}

export function categoryGradient(category: string): string {
  switch (category) {
    case 'wedding':
      return 'linear-gradient(135deg, #7C3AED 0%, #C08497 100%)';
    case 'funeral':
      return 'linear-gradient(135deg, #4B5563 0%, #6D5D6E 100%)';
    case 'corporate':
      return 'linear-gradient(135deg, #4C1D95 0%, #2563EB 100%)';
    case 'social':
      return 'linear-gradient(135deg, #7C3AED 0%, #EC4899 100%)';
    case 'concert':
      return 'linear-gradient(135deg, #2E1065 0%, #7C3AED 60%, #DB2777 100%)';
    case 'sports':
      return 'linear-gradient(135deg, #065F46 0%, #0EA5E9 100%)';
    case 'religious':
      return 'linear-gradient(135deg, #1E3A5F 0%, #6D28D9 100%)';
    default:
      return 'linear-gradient(135deg, #6D28D9 0%, #4C1D95 100%)';
  }
}

/** Resolve the display cover: uploaded image wins, else category default. */
export function resolveEventCover(input: { coverImageUrl?: string; category?: string } | null | undefined): string {
  const uploaded = (input?.coverImageUrl ?? '').trim();
  if (uploaded) return uploaded;
  return defaultCoverForCategory(input?.category ?? '');
}
