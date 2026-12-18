/**
 * Core models â€” field-for-field mirrors of the Flutter Dart models in
 * `lib/models/`. Rows are stored in Dexie as plain objects (`toMap()`), and
 * hydrated back into these classes (`fromMap`) so the getters behave exactly
 * like the Dart getters (isFree, effectivePrice, isCurrentlyFeatured, â€¦).
 */

export function parseDate(value: unknown): Date | null {
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function toIso(value: Date | null | undefined): string | undefined {
  if (!value) return undefined;
  return new Date(value.getTime()).toISOString();
}

// ---------------------------------------------------------------------------
// User
// ---------------------------------------------------------------------------

/** Merged membership: everyone is a `user`, admins are `admin`. */
export type Role = 'user' | 'admin';

/** Who can see a profile's posts and follower-only information. */
export type ProfileVisibility = 'public' | 'followers';
/** Who is allowed to start a direct conversation with this account. */
export type MessagePermission = 'everyone' | 'followers' | 'nobody';

export class User {
  uid: string;
  name: string;
  /** Public handle shown on profiles (without the leading @). */
  username: string;
  phone: string;
  email: string;
  roles: Role[];
  bio: string;
  avatarUrl: string;
  bannerUrl: string;
  profileVisibility: ProfileVisibility;
  messagePermission: MessagePermission;
  followers: number;
  following: number;
  createdAt: Date;
  savedEventIds: string[];
  /** Bookmarked feed posts (deduplicated). */
  savedPostIds: string[];
  /** Posts this user hid from their own feed. */
  hiddenPostIds: string[];
  remindersEnabled: boolean;
  messageNotifsEnabled: boolean;
  followerNotifsEnabled: boolean;
  promoNotifsEnabled: boolean;
  blockedUids: string[];
  savedMomoNumber: string;
  savedMomoNetwork: string;
  /** Organizer contact / verification (private). Ghana Card is never shown publicly. */
  ghanaCardNumber: string;
  residentialAddress: string;
  digitalAddress: string;
  landmark: string;
  /** organizer verification / moderation (admin actions) */
  verified: boolean;
  suspended: boolean;

  constructor(init: Partial<User> & { uid: string; createdAt: Date }) {
    this.uid = init.uid;
    this.name = init.name ?? '';
    this.username = init.username ?? '';
    this.phone = init.phone ?? '';
    this.email = init.email ?? '';
    this.roles = init.roles ?? [];
    this.bio = init.bio ?? '';
    this.avatarUrl = init.avatarUrl ?? '';
    this.bannerUrl = init.bannerUrl ?? '';
    this.profileVisibility =
      init.profileVisibility === 'followers' ? 'followers' : 'public';
    this.messagePermission =
      init.messagePermission === 'followers' || init.messagePermission === 'nobody'
        ? init.messagePermission
        : 'everyone';
    this.followers = init.followers ?? 0;
    this.following = init.following ?? 0;
    this.createdAt = init.createdAt;
    this.savedEventIds = init.savedEventIds ?? [];
    this.savedPostIds = init.savedPostIds ?? [];
    this.hiddenPostIds = init.hiddenPostIds ?? [];
    this.remindersEnabled = init.remindersEnabled ?? true;
    this.messageNotifsEnabled = init.messageNotifsEnabled ?? true;
    this.followerNotifsEnabled = init.followerNotifsEnabled ?? true;
    this.promoNotifsEnabled = init.promoNotifsEnabled ?? false;
    this.blockedUids = init.blockedUids ?? [];
    this.savedMomoNumber = init.savedMomoNumber ?? '';
    this.savedMomoNetwork = init.savedMomoNetwork ?? '';
    this.ghanaCardNumber = init.ghanaCardNumber ?? '';
    this.residentialAddress = init.residentialAddress ?? '';
    this.digitalAddress = init.digitalAddress ?? '';
    this.landmark = init.landmark ?? '';
    this.verified = init.verified ?? false;
    this.suspended = init.suspended ?? false;
  }

  get isAdmin(): boolean {
    return this.roles.includes('admin');
  }

  static fromMap(id: string, map: Record<string, unknown>): User {
    return new User({
      uid: (map.uid as string) ?? id,
      name: (map.name as string) ?? '',
      username: (map.username as string) ?? '',
      phone: (map.phone as string) ?? '',
      email: (map.email as string) ?? '',
      roles: ((map.roles as string[]) ?? []) as Role[],
      bio: (map.bio as string) ?? '',
      avatarUrl: (map.avatarUrl as string) ?? '',
      bannerUrl: (map.bannerUrl as string) ?? '',
      profileVisibility:
        map.profileVisibility === 'followers' ? 'followers' : 'public',
      messagePermission:
        map.messagePermission === 'followers' || map.messagePermission === 'nobody'
          ? map.messagePermission
          : 'everyone',
      followers: Number(map.followers ?? 0),
      following: Number(map.following ?? 0),
      createdAt: parseDate(map.createdAt) ?? new Date(0),
      savedEventIds: (map.savedEventIds as string[]) ?? [],
      savedPostIds: (map.savedPostIds as string[]) ?? [],
      hiddenPostIds: (map.hiddenPostIds as string[]) ?? [],
      remindersEnabled: map.remindersEnabled !== false,
      messageNotifsEnabled: map.messageNotifsEnabled !== false,
      followerNotifsEnabled: map.followerNotifsEnabled !== false,
      promoNotifsEnabled: map.promoNotifsEnabled === true,
      blockedUids: (map.blockedUids as string[]) ?? [],
      savedMomoNumber: (map.savedMomoNumber as string) ?? '',
      savedMomoNetwork: (map.savedMomoNetwork as string) ?? '',
      ghanaCardNumber: (map.ghanaCardNumber as string) ?? '',
      residentialAddress: (map.residentialAddress as string) ?? '',
      digitalAddress: (map.digitalAddress as string) ?? '',
      landmark: (map.landmark as string) ?? '',
      verified: map.verified === true,
      suspended: map.suspended === true,
    });
  }

  toMap(): Record<string, unknown> {
    return {
      uid: this.uid,
      name: this.name,
      username: this.username,
      phone: this.phone,
      email: this.email,
      roles: this.roles,
      bio: this.bio,
      avatarUrl: this.avatarUrl,
      bannerUrl: this.bannerUrl,
      profileVisibility: this.profileVisibility,
      messagePermission: this.messagePermission,
      followers: this.followers,
      following: this.following,
      createdAt: this.createdAt.toISOString(),
      savedEventIds: this.savedEventIds,
      savedPostIds: this.savedPostIds,
      hiddenPostIds: this.hiddenPostIds,
      remindersEnabled: this.remindersEnabled,
      messageNotifsEnabled: this.messageNotifsEnabled,
      followerNotifsEnabled: this.followerNotifsEnabled,
      promoNotifsEnabled: this.promoNotifsEnabled,
      blockedUids: this.blockedUids,
      savedMomoNumber: this.savedMomoNumber,
      savedMomoNetwork: this.savedMomoNetwork,
      ghanaCardNumber: this.ghanaCardNumber,
      residentialAddress: this.residentialAddress,
      digitalAddress: this.digitalAddress,
      landmark: this.landmark,
      verified: this.verified,
      suspended: this.suspended,
    };
  }
}

// ---------------------------------------------------------------------------
// Event / EventTicket
// ---------------------------------------------------------------------------

export type EventCategory =
  | 'wedding'
  | 'funeral'
  | 'corporate'
  | 'social'
  | 'concert'
  | 'sports'
  | 'religious'
  | 'other';
export type EventStatus =
  | 'draft'
  | 'pending_review'
  | 'published'
  | 'completed'
  | 'rejected'
  | 'cancelled';

// ---------------------------------------------------------------------------
// Ticket design (per-event customization stored on the event row)
// ---------------------------------------------------------------------------

export type TicketLayout = 'classic' | 'split' | 'minimal' | 'bold' | 'elegant';
export type TicketPattern =
  | 'none'
  | 'confetti'
  | 'music'
  | 'grid'
  | 'sport'
  | 'floral'
  | 'rays'
  | 'memorial'
  | 'dots'
  | 'geometric';

export interface TicketThemeCustomization {
  /** Preset id, or omitted/`auto` for the category default. */
  presetId?: string;
  primaryColor?: string;
  secondaryColor?: string;
  backgroundColor?: string;
  backgroundImageUrl?: string;
  eventLogoUrl?: string;
  organizerLogoUrl?: string;
  pattern?: TicketPattern;
  layout?: TicketLayout;
}

function sanitizeTicketTheme(input: unknown): TicketThemeCustomization {
  if (input == null || typeof input !== 'object') return {};
  const raw = input as Record<string, unknown>;
  const out: TicketThemeCustomization = {};
  const str = (key: string): string | undefined => {
    const value = raw[key];
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
  };
  const presetId = str('presetId');
  if (presetId && presetId !== 'auto') out.presetId = presetId;
  for (const key of ['primaryColor', 'secondaryColor', 'backgroundColor'] as const) {
    const value = str(key);
    if (value && /^#[0-9a-fA-F]{6}$/.test(value)) out[key] = value;
  }
  for (const key of ['backgroundImageUrl', 'eventLogoUrl', 'organizerLogoUrl'] as const) {
    const value = str(key);
    if (value) out[key] = value;
  }
  const pattern = str('pattern');
  const patterns: TicketPattern[] = [
    'none', 'confetti', 'music', 'grid', 'sport', 'floral', 'rays', 'memorial', 'dots', 'geometric',
  ];
  if (pattern && (patterns as string[]).includes(pattern)) out.pattern = pattern as TicketPattern;
  const layout = str('layout');
  const layouts: TicketLayout[] = ['classic', 'split', 'minimal', 'bold', 'elegant'];
  if (layout && (layouts as string[]).includes(layout)) out.layout = layout as TicketLayout;
  return out;
}

export class EventTicket {
  name: string;
  price: number;
  capacity: number;
  earlyBirdPrice?: number;
  earlyBirdUntil?: string;
  /** Optional per-tier purchase cap per booking (0/undefined = no tier cap). */
  maxPerBooking?: number;

  constructor(init: {
    name: string;
    price: number;
    capacity: number;
    earlyBirdPrice?: number;
    earlyBirdUntil?: string;
    maxPerBooking?: number;
  }) {
    this.name = init.name;
    this.price = init.price;
    this.capacity = init.capacity;
    this.earlyBirdPrice = init.earlyBirdPrice;
    this.earlyBirdUntil = init.earlyBirdUntil;
    this.maxPerBooking = init.maxPerBooking;
  }

  /** Early-bird applies only while the price is a real discount and the end date is in the future. */
  get hasEarlyBird(): boolean {
    if (this.earlyBirdPrice == null || this.earlyBirdUntil == null) return false;
    if (this.earlyBirdPrice <= 0 || this.earlyBirdPrice >= this.price) return false;
    const until = parseDate(this.earlyBirdUntil);
    if (!until) return false;
    return Date.now() < until.getTime();
  }

  /** All pricing/charging must use effectivePrice. */
  get effectivePrice(): number {
    return this.hasEarlyBird ? (this.earlyBirdPrice as number) : this.price;
  }

  static fromMap(map: Record<string, unknown>): EventTicket {
    return new EventTicket({
      name: (map.name as string) ?? '',
      price: Number(map.price ?? 0),
      capacity: Number(map.capacity ?? 0),
      earlyBirdPrice:
        map.earlyBirdPrice == null ? undefined : Number(map.earlyBirdPrice),
      earlyBirdUntil: (map.earlyBirdUntil as string) ?? undefined,
      maxPerBooking:
        map.maxPerBooking == null || Number(map.maxPerBooking) <= 0
          ? undefined
          : Math.floor(Number(map.maxPerBooking)),
    });
  }

  toMap(): Record<string, unknown> {
    const out: Record<string, unknown> = {
      name: this.name,
      price: this.price,
      capacity: this.capacity,
    };
    if (this.earlyBirdPrice != null) out.earlyBirdPrice = this.earlyBirdPrice;
    if (this.earlyBirdUntil != null) out.earlyBirdUntil = this.earlyBirdUntil;
    if (this.maxPerBooking != null && this.maxPerBooking > 0) {
      out.maxPerBooking = this.maxPerBooking;
    }
    return out;
  }
}

export class Event {
  id: string;
  ownerId: string;
  title: string;
  category: EventCategory;
  /** Programme/format name (distinct from category). */
  programme: string;
  date: Date;
  venue: string;
  /** Optional structured address for the venue/centre. */
  venueAddress: string;
  /** Linked event centre id, when selected from directory. */
  eventCentreId: string;
  lat: number;
  lng: number;
  description: string;
  ticketTypes: EventTicket[];
  status: EventStatus;
  coverImageUrl: string;
  mediaUrls: string[];
  thankYouMessage: string;
  featured: boolean;
  featuredUntil?: string;
  collaboratorIds: string[];
  /** Organizer customization for dynamically themed tickets. */
  ticketTheme: TicketThemeCustomization;
  /** Optional event-wide purchase cap per booking (0/undefined = no event cap). */
  maxTicketsPerBooking?: number;

  constructor(init: Partial<Event> & { id: string; ownerId: string; title: string; date: Date }) {
    this.id = init.id;
    this.ownerId = init.ownerId;
    this.title = init.title;
    this.category = init.category ?? 'social';
    this.programme = init.programme ?? '';
    this.date = init.date;
    this.venue = init.venue ?? '';
    this.venueAddress = init.venueAddress ?? '';
    this.eventCentreId = init.eventCentreId ?? '';
    this.lat = init.lat ?? 0;
    this.lng = init.lng ?? 0;
    this.description = init.description ?? '';
    this.ticketTypes = init.ticketTypes ?? [];
    this.status = init.status ?? 'pending_review';
    this.coverImageUrl = init.coverImageUrl ?? '';
    this.mediaUrls = init.mediaUrls ?? [];
    this.thankYouMessage = init.thankYouMessage ?? '';
    this.featured = init.featured ?? false;
    this.featuredUntil = init.featuredUntil;
    this.collaboratorIds = init.collaboratorIds ?? [];
    this.ticketTheme = sanitizeTicketTheme(init.ticketTheme);
    this.maxTicketsPerBooking =
      init.maxTicketsPerBooking != null && Number(init.maxTicketsPerBooking) > 0
        ? Math.floor(Number(init.maxTicketsPerBooking))
        : undefined;
  }

  get allMediaUrls(): string[] {
    const urls: string[] = [];
    if (this.coverImageUrl) urls.push(this.coverImageUrl);
    for (const u of this.mediaUrls) if (u && !urls.includes(u)) urls.push(u);
    return urls;
  }

  get isVideoUrl(): boolean {
    return Event.isVideo(this.coverImageUrl);
  }

  static isVideo(url: string): boolean {
    const l = url.trim().toLowerCase();
    if (l.startsWith('data:')) return l.startsWith('data:video/');
    return l.endsWith('.mp4') || l.endsWith('.mov') || l.endsWith('.webm');
  }

  /** An event with no paid ticket types is free. */
  get isFree(): boolean {
    return this.ticketTypes.every((t) => t.price === 0);
  }

  get isCurrentlyFeatured(): boolean {
    if (!this.featured) return false;
    const until = this.featuredUntil ? parseDate(this.featuredUntil) : null;
    if (!until) return false;
    return until.getTime() > Date.now();
  }

  get cheapestPrice(): number {
    if (this.ticketTypes.length === 0) return 0;
    return this.ticketTypes.reduce(
      (min, t) => Math.min(min, t.effectivePrice),
      Number.POSITIVE_INFINITY,
    );
  }

  get cheapestOriginalPrice(): number {
    if (this.ticketTypes.length === 0) return 0;
    return this.ticketTypes.reduce(
      (min, t) => Math.min(min, t.price),
      Number.POSITIVE_INFINITY,
    );
  }

  get isTerminal(): boolean {
    return this.status === 'cancelled' || this.status === 'completed';
  }

  static fromMap(id: string, map: Record<string, unknown>): Event {
    return new Event({
      id,
      ownerId: (map.ownerId as string) ?? '',
      title: (map.title as string) ?? '',
      category: ((map.category as string) ?? 'social') as EventCategory,
      programme: (map.programme as string) ?? '',
      date: parseDate(map.date) ?? new Date(0),
      venue: (map.venue as string) ?? '',
      venueAddress: (map.venueAddress as string) ?? '',
      eventCentreId: (map.eventCentreId as string) ?? '',
      lat: Number(map.lat ?? 0),
      lng: Number(map.lng ?? 0),
      description: (map.description as string) ?? '',
      ticketTypes: ((map.ticketTypes as Record<string, unknown>[]) ?? []).map(
        EventTicket.fromMap,
      ),
      status: ((map.status as string) ?? 'pending_review') as EventStatus,
      coverImageUrl: (map.coverImageUrl as string) ?? '',
      mediaUrls: (map.mediaUrls as string[]) ?? [],
      thankYouMessage: (map.thankYouMessage as string) ?? '',
      featured: map.featured === true,
      featuredUntil: (map.featuredUntil as string) ?? undefined,
      collaboratorIds: (map.collaboratorIds as string[]) ?? [],
      ticketTheme: sanitizeTicketTheme(map.ticketTheme),
      maxTicketsPerBooking:
        map.maxTicketsPerBooking == null ? undefined : Number(map.maxTicketsPerBooking),
    });
  }

  toMap(): Record<string, unknown> {
    return {
      ownerId: this.ownerId,
      title: this.title,
      category: this.category,
      programme: this.programme,
      date: this.date.toISOString(),
      venue: this.venue,
      venueAddress: this.venueAddress,
      eventCentreId: this.eventCentreId,
      lat: this.lat,
      lng: this.lng,
      description: this.description,
      ticketTypes: this.ticketTypes.map((t) => t.toMap()),
      status: this.status,
      coverImageUrl: this.coverImageUrl,
      mediaUrls: this.mediaUrls,
      thankYouMessage: this.thankYouMessage,
      featured: this.featured,
      featuredUntil: this.featuredUntil ?? null,
      collaboratorIds: this.collaboratorIds,
      ticketTheme: this.ticketTheme,
      maxTicketsPerBooking: this.maxTicketsPerBooking ?? null,
    };
  }
}

// ---------------------------------------------------------------------------
// Registration / Booking / Payment / Refund
// ---------------------------------------------------------------------------

export class Registration {
  id: string;
  eventId: string;
  userId: string;
  fullName: string;
  phone: string;
  invitedGuestCount: number;
  gender: string;
  dietary: string;
  attendeeType: string;
  organization: string;
  jobTitle: string;
  emergencyContact: string;
  emergencyPhone: string;
  ticketType: string;

  constructor(
    init: Partial<Registration> & { id: string; eventId: string; userId: string; fullName: string },
  ) {
    this.id = init.id;
    this.eventId = init.eventId;
    this.userId = init.userId;
    this.fullName = init.fullName;
    this.phone = init.phone ?? '';
    this.invitedGuestCount = init.invitedGuestCount ?? 0;
    this.gender = init.gender ?? '';
    this.dietary = init.dietary ?? '';
    this.attendeeType = init.attendeeType ?? '';
    this.organization = init.organization ?? '';
    this.jobTitle = init.jobTitle ?? '';
    this.emergencyContact = init.emergencyContact ?? '';
    this.emergencyPhone = init.emergencyPhone ?? '';
    this.ticketType = init.ticketType ?? '';
  }

  static fromMap(id: string, map: Record<string, unknown>): Registration {
    return new Registration({
      id,
      eventId: (map.eventId as string) ?? '',
      userId: (map.userId as string) ?? '',
      fullName: (map.fullName as string) ?? '',
      phone: (map.phone as string) ?? '',
      invitedGuestCount: Number(map.invitedGuestCount ?? 0),
      gender: (map.gender as string) ?? '',
      dietary: (map.dietary as string) ?? '',
      attendeeType: (map.attendeeType as string) ?? '',
      organization: (map.organization as string) ?? '',
      jobTitle: (map.jobTitle as string) ?? '',
      emergencyContact: (map.emergencyContact as string) ?? '',
      emergencyPhone: (map.emergencyPhone as string) ?? '',
      ticketType: (map.ticketType as string) ?? '',
    });
  }

  toMap(): Record<string, unknown> {
    return {
      eventId: this.eventId,
      userId: this.userId,
      fullName: this.fullName,
      phone: this.phone,
      invitedGuestCount: this.invitedGuestCount,
      gender: this.gender,
      dietary: this.dietary,
      attendeeType: this.attendeeType,
      organization: this.organization,
      jobTitle: this.jobTitle,
      emergencyContact: this.emergencyContact,
      emergencyPhone: this.emergencyPhone,
      ticketType: this.ticketType,
    };
  }
}

export type BookingStatus = 'pending' | 'confirmed' | 'payment_failed' | 'cancelled';

export interface BookingItem {
  tierName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  /** Optional per-ticket attendee names aligned by index within this tier's quantity. */
  attendeeNames?: string[];
}

function normalizeBookingItem(raw: Record<string, unknown>): BookingItem {
  const quantity = Math.max(1, Math.floor(Number(raw.quantity ?? 1) || 1));
  const item: BookingItem = {
    tierName: String(raw.tierName ?? raw.ticketType ?? ''),
    quantity,
    unitPrice: Number(raw.unitPrice ?? 0),
    subtotal: Number(raw.subtotal ?? 0),
  };
  if (Array.isArray(raw.attendeeNames)) {
    item.attendeeNames = (raw.attendeeNames as unknown[]).map((name) =>
      name == null ? '' : String(name),
    );
  }
  return item;
}

export type TicketStatus = 'valid' | 'void' | 'cancelled';

/**
 * One physical ticket. Every unit purchased gets its own row with a unique
 * id and high-entropy QR verification code, linked to its parent booking.
 */
export class Ticket {
  id: string;
  qrCode: string;
  bookingId: string;
  eventId: string;
  regId: string;
  userId: string;
  ticketType: string;
  holderName: string;
  seatNumber: string;
  price: number;
  ticketNumber: number;
  status: TicketStatus;
  checkedIn: boolean;
  checkedInAt?: Date;
  createdAt: string;

  constructor(
    init: Partial<Ticket> & { id: string; qrCode: string; bookingId: string; eventId: string },
  ) {
    this.id = init.id;
    this.qrCode = init.qrCode;
    this.bookingId = init.bookingId;
    this.eventId = init.eventId;
    this.regId = init.regId ?? '';
    this.userId = init.userId ?? '';
    this.ticketType = init.ticketType ?? '';
    this.holderName = init.holderName ?? '';
    this.seatNumber = init.seatNumber ?? '';
    this.price = Number(init.price ?? 0);
    this.ticketNumber = Number(init.ticketNumber ?? 1);
    this.status = init.status ?? 'valid';
    this.checkedIn = init.checkedIn ?? false;
    this.checkedInAt = init.checkedInAt;
    this.createdAt = init.createdAt ?? '';
  }

  static fromMap(id: string, map: Record<string, unknown>): Ticket {
    const status = String(map.status ?? 'valid');
    return new Ticket({
      id,
      qrCode: (map.qrCode as string) ?? '',
      bookingId: (map.bookingId as string) ?? '',
      eventId: (map.eventId as string) ?? '',
      regId: (map.regId as string) ?? '',
      userId: (map.userId as string) ?? '',
      ticketType: (map.ticketType as string) ?? '',
      holderName: (map.holderName as string) ?? '',
      seatNumber: (map.seatNumber as string) ?? '',
      price: Number(map.price ?? 0),
      ticketNumber: Number(map.ticketNumber ?? 1),
      status: (status === 'void' || status === 'cancelled' ? status : 'valid') as TicketStatus,
      checkedIn: map.checkedIn === true,
      checkedInAt: parseDate(map.checkedInAt) ?? undefined,
      createdAt: (map.createdAt as string) ?? '',
    });
  }

  toMap(): Record<string, unknown> {
    return {
      qrCode: this.qrCode,
      bookingId: this.bookingId,
      eventId: this.eventId,
      regId: this.regId,
      userId: this.userId,
      ticketType: this.ticketType,
      holderName: this.holderName,
      seatNumber: this.seatNumber,
      price: this.price,
      ticketNumber: this.ticketNumber,
      status: this.status,
      checkedIn: this.checkedIn,
      ...(this.checkedInAt ? { checkedInAt: this.checkedInAt.toISOString() } : {}),
      createdAt: this.createdAt,
    };
  }
}

export class Booking {
  id: string;
  regId: string;
  eventId: string;
  userId: string;
  status: BookingStatus;
  qrCode: string;
  seatNumber: string;
  checkedIn: boolean;
  checkedInAt?: Date;
  /** Itemised tiers purchased in this booking. */
  items: BookingItem[];
  /** Ids of the individual ticket rows issued for this booking. */
  ticketIds: string[];
  quantity: number;
  subtotal: number;
  discountAmount: number;
  total: number;
  discountCodeId?: string;
  createdAt: string;

  constructor(
    init: Partial<Booking> & { id: string; regId: string; eventId: string; userId: string },
  ) {
    this.id = init.id;
    this.regId = init.regId;
    this.eventId = init.eventId;
    this.userId = init.userId;
    this.status = init.status ?? 'pending';
    this.qrCode = init.qrCode ?? '';
    this.seatNumber = init.seatNumber ?? '';
    this.checkedIn = init.checkedIn ?? false;
    this.checkedInAt = init.checkedInAt;
    this.items = (init.items ?? []).map((item) =>
      normalizeBookingItem(item as unknown as Record<string, unknown>),
    );
    this.ticketIds = init.ticketIds ?? [];
    const itemQuantity = this.items.reduce((sum, item) => sum + item.quantity, 0);
    const initQuantity = Number(init.quantity ?? 0);
    this.quantity =
      initQuantity > 0 ? Math.floor(initQuantity) : itemQuantity > 0 ? itemQuantity : 1;
    this.subtotal = Number(init.subtotal ?? 0);
    this.discountAmount = Number(init.discountAmount ?? 0);
    this.total = Number(init.total ?? 0);
    this.discountCodeId = init.discountCodeId;
    this.createdAt = init.createdAt ?? '';
  }

  static fromMap(id: string, map: Record<string, unknown>): Booking {
    const rawItems = Array.isArray(map.items) ? (map.items as Record<string, unknown>[]) : [];
    const items = rawItems.map(normalizeBookingItem);
    const rawTicketIds = Array.isArray(map.ticketIds)
      ? (map.ticketIds as unknown[]).map((value) => String(value ?? '')).filter((v) => v.length > 0)
      : [];
    const itemQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
    const rawQuantity = Number(map.quantity ?? 0);
    return new Booking({
      id,
      regId: (map.regId as string) ?? '',
      eventId: (map.eventId as string) ?? '',
      userId: (map.userId as string) ?? '',
      status: ((map.status as string) ?? 'pending') as BookingStatus,
      qrCode: (map.qrCode as string) ?? '',
      seatNumber: (map.seatNumber as string) ?? '',
      checkedIn: map.checkedIn === true,
      checkedInAt: parseDate(map.checkedInAt) ?? undefined,
      items,
      ticketIds: rawTicketIds,
      quantity: rawQuantity > 0 ? Math.floor(rawQuantity) : itemQuantity > 0 ? itemQuantity : 1,
      subtotal: Number(map.subtotal ?? 0),
      discountAmount: Number(map.discountAmount ?? 0),
      total: Number(map.total ?? 0),
      discountCodeId:
        typeof map.discountCodeId === 'string' && map.discountCodeId.length > 0
          ? map.discountCodeId
          : undefined,
      createdAt: (map.createdAt as string) ?? '',
    });
  }

  toMap(): Record<string, unknown> {
    return {
      regId: this.regId,
      eventId: this.eventId,
      userId: this.userId,
      status: this.status,
      qrCode: this.qrCode,
      seatNumber: this.seatNumber,
      checkedIn: this.checkedIn,
      ...(this.checkedInAt ? { checkedInAt: this.checkedInAt.toISOString() } : {}),
      items: this.items.map((item) => ({
        tierName: item.tierName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
        ...(item.attendeeNames ? { attendeeNames: item.attendeeNames } : {}),
      })),
      ticketIds: this.ticketIds,
      quantity: this.quantity,
      subtotal: this.subtotal,
      discountAmount: this.discountAmount,
      total: this.total,
      ...(this.discountCodeId ? { discountCodeId: this.discountCodeId } : {}),
      createdAt: this.createdAt,
    };
  }
}

export type PaymentStatus = 'pending' | 'success' | 'failed' | 'refunded';

export class Payment {
  id: string;
  bookingId: string;
  amount: number;
  momoRef: string;
  platformFee: number;
  organizerPayout: number;
  status: PaymentStatus;

  constructor(
    init: Partial<Payment> & { id: string; bookingId: string; amount: number },
  ) {
    this.id = init.id;
    this.bookingId = init.bookingId;
    this.amount = init.amount;
    this.momoRef = init.momoRef ?? '';
    this.platformFee = init.platformFee ?? 0;
    this.organizerPayout = init.organizerPayout ?? 0;
    this.status = init.status ?? 'pending';
  }

  static fromMap(id: string, map: Record<string, unknown>): Payment {
    return new Payment({
      id,
      bookingId: (map.bookingId as string) ?? '',
      amount: Number(map.amount ?? 0),
      momoRef: (map.momoRef as string) ?? '',
      platformFee: Number(map.platformFee ?? 0),
      organizerPayout: Number(map.organizerPayout ?? 0),
      status: ((map.status as string) ?? 'pending') as PaymentStatus,
    });
  }

  toMap(): Record<string, unknown> {
    return {
      bookingId: this.bookingId,
      amount: this.amount,
      momoRef: this.momoRef,
      platformFee: this.platformFee,
      organizerPayout: this.organizerPayout,
      status: this.status,
    };
  }
}

export type RefundStatus = 'requested' | 'approved' | 'denied' | 'completed';

export class Refund {
  id: string;
  bookingId: string;
  paymentId: string;
  amount: number;
  status: RefundStatus;
  requestedAt: string;
  resolvedAt?: string;
  denialReason?: string;

  constructor(init: {
    id: string;
    bookingId: string;
    paymentId: string;
    amount: number;
    status: RefundStatus;
    requestedAt: string;
    resolvedAt?: string;
    denialReason?: string;
  }) {
    this.id = init.id;
    this.bookingId = init.bookingId;
    this.paymentId = init.paymentId;
    this.amount = init.amount;
    this.status = init.status;
    this.requestedAt = init.requestedAt;
    this.resolvedAt = init.resolvedAt;
    this.denialReason = init.denialReason;
  }

  static fromMap(id: string, map: Record<string, unknown>): Refund {
    return new Refund({
      id,
      bookingId: (map.bookingId as string) ?? '',
      paymentId: (map.paymentId as string) ?? '',
      amount: Number(map.amount ?? 0),
      status: ((map.status as string) ?? 'requested') as RefundStatus,
      requestedAt: (map.requestedAt as string) ?? '',
      resolvedAt: (map.resolvedAt as string) ?? undefined,
      denialReason: (map.denialReason as string) ?? undefined,
    });
  }

  toMap(): Record<string, unknown> {
    return {
      bookingId: this.bookingId,
      paymentId: this.paymentId,
      amount: this.amount,
      status: this.status,
      requestedAt: this.requestedAt,
      resolvedAt: this.resolvedAt ?? null,
      denialReason: this.denialReason ?? null,
    };
  }
}




