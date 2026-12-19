/**
 * Business constants — section 4 of the spec.
 * Platform fee is 2%. All simulation is clearly marked.
 */

export const PLATFORM_FEE_RATE = 0.02;

export const MEDIUMS = ['momo', 'card', 'cash', 'bank'] as const;
export type Medium = (typeof MEDIUMS)[number];

export const MOMO_NETWORKS = ['MTN MoMo', 'Telecel Cash', 'AT Money'] as const;

export const CATEGORIES = [
  'wedding',
  'funeral',
  'corporate',
  'social',
  'concert',
  'sports',
  'religious',
  'other',
] as const;

export const CATEGORY_LABELS: Record<(typeof CATEGORIES)[number], string> = {
  wedding: 'Wedding',
  funeral: 'Funeral / memorial',
  corporate: 'Corporate',
  social: 'Social / party',
  concert: 'Concert / music',
  sports: 'Sports',
  religious: 'Religious',
  other: 'Other',
};

/** SIMULATED payout schedule — 1 day after an event ends, one batch per event. */
export const PAYOUT_OFFSET_DAYS = 1;

/** SIMULATED chat message delivery latency (ms). */
export const MESSAGE_DELAY_MS = 400;

/** Temporary status lifetime (24 hours by default, configurable in one place). */
export const STATUS_TTL_HOURS = 24;
export const STATUS_TTL_MS = STATUS_TTL_HOURS * 60 * 60 * 1000;

/** Presence heartbeat cadence + staleness window (ms). */
export const PRESENCE_HEARTBEAT_MS = 20_000;
export const PRESENCE_STALE_MS = 65_000;

/** localStorage prefix for per-conversation unsent drafts. */
export const CHAT_DRAFT_PREFIX = 'eventhub.chat.draft.';

/** SIMULATED push notification: written to the in-app `notifications` table. */
export const PUSH_SIMULATED = true;

/** SIMULATED MoMo/SMS — nothing leaves the device. */
export const PAYMENT_SIMULATED = true;
export const SMS_SIMULATED = true;

export function platformFee(amount: number): number {
  return Math.round(amount * PLATFORM_FEE_RATE * 100) / 100;
}

export function organizerPayout(amount: number): number {
  return Math.round((amount - platformFee(amount)) * 100) / 100;
}
