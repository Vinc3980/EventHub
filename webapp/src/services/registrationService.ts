import { liveQuery, type Observable, type Table } from 'dexie';
import { db } from '../db/db';
import { organizerPayout, platformFee } from '../lib/constants';
import { id, nowIso, randomHex } from '../lib/ids';
import {
  Booking,
  EventTicket,
  InvitedGuest,
  Registration,
  Ticket,
  parseDate,
} from '../models';
import { InvalidCodeException } from './discountService';
import { WaitlistService } from './waitlistService';
import { notificationService } from './notificationService';

async function readDoc(
  table: Table<Record<string, unknown>, string>,
  key: string,
): Promise<Record<string, unknown> | null> {
  const row = await table.get(key);
  return row ? { ...row } : null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseEventDate(value: unknown): Date {
  return parseDate(value) ?? new Date(0);
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

const reminderTimers = new Map<string, ReturnType<typeof setTimeout>>();

function cancelReminder(bookingId: string): void {
  const timer = reminderTimers.get(bookingId);
  if (timer != null) {
    clearTimeout(timer);
    reminderTimers.delete(bookingId);
  }
}

async function scheduleEventReminder(params: {
  bookingId: string;
  eventId: string;
  eventTitle: string;
  eventDate: Date;
  userId?: string;
}): Promise<void> {
  const { bookingId, eventId, eventTitle, eventDate, userId } = params;
  if (userId != null) {
    const user = await db.users.get(userId);
    if (user != null && user.remindersEnabled === false) return;
  }
  cancelReminder(bookingId);

  const scheduledTime = eventDate.getTime() - 24 * 60 * 60 * 1000;
  const now = Date.now();
  let delay: number;
  let body: string;
  if (scheduledTime > now) {
    delay = scheduledTime - now;
    body = 'Your event starts in 24 hours.';
  } else {
    delay = 5000;
    body = 'Your event is starting soon!';
  }
  if (delay > 2147483647) return;

  const timer = setTimeout(() => {
    reminderTimers.delete(bookingId);
    if (userId == null || userId.length === 0) return;
    // SIMULATED: event reminder — persisted to the local notifications table.
    void db.notifications.put({
      id: id('ntf'),
      uid: userId,
      userId,
      title: `Upcoming: ${eventTitle}`,
      body,
      type: 'event_reminder',
      targetType: 'event',
      targetId: eventId,
      eventId,
      bookingId,
      referenceId: bookingId,
      read: false,
      createdAt: nowIso(),
    });
  }, delay);
  reminderTimers.set(bookingId, timer);
}

export class MomoPaymentException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MomoPaymentException';
  }

  toString(): string {
    return this.message;
  }
}

export class SoldOutException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SoldOutException';
  }

  toString(): string {
    return this.message;
  }
}

export class BookingLimitException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BookingLimitException';
  }

  toString(): string {
    return this.message;
  }
}

export class CheckInException extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'CheckInException';
    this.code = code;
  }

  toString(): string {
    return this.message;
  }
}

export interface MomoPaymentRequest {
  paymentId: string;
  bookingId: string;
  status: string;
}

export interface CheckInResult {
  success: boolean;
  fullName: string;
  seatNumber: string;
}

export interface QuoteItemInput {
  tierName: string;
  quantity: number;
  attendeeNames?: string[];
}

export interface QuotedItem {
  tierName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  attendeeNames: string[];
}

export interface BookingQuote {
  eventId: string;
  items: QuotedItem[];
  quantity: number;
  subtotal: number;
  discountCodeId?: string;
  discountPercent: number;
  discountAmount: number;
  total: number;
}

interface AggregatedItem {
  tierName: string;
  quantity: number;
  attendeeNames: string[];
}

function storedItemsFromBookingRow(bookingRow: Record<string, unknown>): QuoteItemInput[] {
  const rawItems = bookingRow['items'];
  if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
  return (rawItems as Record<string, unknown>[]).map((raw) => ({
    tierName: String(raw['tierName'] ?? raw['ticketType'] ?? ''),
    quantity: Math.max(1, Math.floor(Number(raw['quantity'] ?? 1) || 1)),
    attendeeNames: Array.isArray(raw['attendeeNames'])
      ? (raw['attendeeNames'] as unknown[]).map((name) => (name == null ? '' : String(name)))
      : undefined,
  }));
}

export class RegistrationService {
  async cancelBooking(
    bookingId: string,
    { byOrganizer: _byOrganizer }: { byOrganizer: boolean },
  ): Promise<void> {
    const bookingData = await readDoc(db.bookings, bookingId);
    if (bookingData == null) return;

    const eventId = (bookingData['eventId'] as string) ?? '';
    const tiers = await this._distinctBookingTiers(bookingData);

    await db.transaction('rw', db.bookings, db.tickets, async () => {
      const current = await readDoc(db.bookings, bookingId);
      if (current == null) return;
      await db.bookings.put({
        ...current,
        id: bookingId,
        status: 'cancelled',
      });
      const ticketRows = await db.tickets.where('bookingId').equals(bookingId).toArray();
      for (const row of ticketRows) {
        await db.tickets.put({
          ...row,
          id: String(row['id'] ?? ''),
          status: 'void',
        });
      }
    });

    cancelReminder(bookingId);

    const bookingUserId =
      typeof bookingData['userId'] === 'string' ? bookingData['userId'] : '';
    if (bookingUserId.length > 0 && (await db.users.get(bookingUserId)) != null) {
      const event = await readDoc(db.events, eventId);
      const eventTitle = (event?.['title'] as string) ?? 'your event';
      await notificationService.saveLocal({
        uid: bookingUserId,
        type: 'booking_cancelled',
        title: 'Booking cancelled',
        body: `Your booking for ${eventTitle} has been cancelled.`,
        targetType: 'booking',
        targetId: bookingId,
        bookingId,
        eventId,
        referenceId: bookingId,
      });
    }

    if (eventId.length > 0) {
      const waitlistService = new WaitlistService();
      for (const tierName of tiers) {
        if (tierName.length > 0) {
          await waitlistService.notifyNextInLine(eventId, tierName);
        }
      }
    }
  }

  private async _distinctBookingTiers(bookingData: Record<string, unknown>): Promise<string[]> {
    const tiers = new Set<string>();
    const rawItems = bookingData['items'];
    if (Array.isArray(rawItems) && rawItems.length > 0) {
      for (const raw of rawItems as Record<string, unknown>[]) {
        const name = String(raw['tierName'] ?? raw['ticketType'] ?? '').trim();
        if (name.length > 0) tiers.add(name);
      }
    }
    if (tiers.size === 0) {
      const regId = bookingData['regId'] as string | null;
      if (regId != null) {
        const reg = await readDoc(db.registrations, regId);
        const tierName = String(reg?.['ticketType'] ?? '').trim();
        if (tierName.length > 0) tiers.add(tierName);
      }
    }
    return Array.from(tiers);
  }

  async submitRegistration(registration: Registration): Promise<string> {
    if (registration.ticketType.length > 0) {
      const remaining = await this._remainingCapacity(
        registration.eventId,
        registration.ticketType,
      );
      if (remaining <= 0) {
        throw new SoldOutException(
          'This ticket type just sold out. Pick another.',
        );
      }
    }

    const regId = id('reg');
    await db.registrations.put({ ...registration.toMap(), id: regId });
    return regId;
  }

  private async _remainingCapacity(eventId: string, tierName: string): Promise<number> {
    const event = await readDoc(db.events, eventId);
    if (event == null) return -1;
    const ticketTypes = (event['ticketTypes'] as Record<string, unknown>[]) ?? [];
    for (const ticket of ticketTypes) {
      if ((ticket['name'] as string) == tierName) {
        const capacity = Number(ticket['capacity'] ?? 0);
        const used = await this._usedForTier(eventId, tierName);
        return capacity - used;
      }
    }
    return -1;
  }

  // -------------------------------------------------------------------------
  // Quote / availability
  // -------------------------------------------------------------------------

  private _aggregateItems(inputItems: QuoteItemInput[], fallbackTierName: string): AggregatedItem[] {
    const source: QuoteItemInput[] =
      inputItems.length > 0
        ? inputItems
        : [{ tierName: fallbackTierName, quantity: 1 }];
    const order: string[] = [];
    const map = new Map<string, AggregatedItem>();
    for (const raw of source) {
      const tierName = String(raw?.tierName ?? '').trim();
      const quantity = Number(raw?.quantity);
      if (!Number.isFinite(quantity) || !Number.isInteger(quantity) || quantity <= 0) {
        throw new Error('Invalid ticket quantity.');
      }
      let entry = map.get(tierName);
      if (!entry) {
        entry = { tierName, quantity: 0, attendeeNames: [] };
        map.set(tierName, entry);
        order.push(tierName);
      }
      entry.quantity += quantity;
      for (let i = 0; i < quantity; i++) {
        const rawName = Array.isArray(raw.attendeeNames) ? raw.attendeeNames[i] : undefined;
        entry.attendeeNames.push(typeof rawName === 'string' ? rawName.trim() : '');
      }
    }
    return order.map((key) => map.get(key) as AggregatedItem);
  }

  private async _tierQuantitiesForBooking(
    booking: Record<string, unknown>,
  ): Promise<Record<string, number>> {
    const result: Record<string, number> = {};
    const rawItems = booking['items'];
    if (Array.isArray(rawItems) && rawItems.length > 0) {
      for (const raw of rawItems as Record<string, unknown>[]) {
        const name = String(raw['tierName'] ?? raw['ticketType'] ?? '');
        const quantity = Math.floor(Number(raw['quantity'] ?? 0));
        if (quantity > 0) result[name] = (result[name] ?? 0) + quantity;
      }
      return result;
    }
    const regId = booking['regId'] as string | null;
    if (regId != null) {
      const reg = await readDoc(db.registrations, regId);
      const tierName = (reg?.['ticketType'] as string) ?? '';
      if (tierName.length > 0) result[tierName] = 1;
    }
    return result;
  }

  private async _usedForTier(
    eventId: string,
    tierName: string,
    excludeBookingId?: string,
  ): Promise<number> {
    const bookings = await db.bookings.where('eventId').equals(eventId).toArray();
    let used = 0;
    for (const booking of bookings) {
      const status = String(booking['status'] ?? '');
      if (status !== 'confirmed' && status !== 'pending') continue;
      const bookingId = String(booking['id'] ?? '');
      if (excludeBookingId && bookingId === excludeBookingId) continue;
      const quantities = await this._tierQuantitiesForBooking(booking);
      used += quantities[tierName] ?? 0;
    }
    return used;
  }

  private async _validateDiscountForEvent(
    eventId: string,
    discountCodeId: string,
  ): Promise<Record<string, unknown>> {
    const row = await db.discountCodes.get(discountCodeId);
    if (row == null || row['eventId'] !== eventId) {
      throw new InvalidCodeException('Invalid discount code.');
    }
    if (row['active'] === false) {
      throw new InvalidCodeException('This discount code is no longer active.');
    }
    const expiresRaw = row['expiresAt'];
    if (typeof expiresRaw === 'string' && expiresRaw.length > 0) {
      const expiry = parseDate(expiresRaw);
      if (expiry != null && expiry.getTime() < Date.now()) {
        throw new InvalidCodeException('This discount code has expired.');
      }
    }
    const capacity = Number(row['capacity'] ?? 0) || Number(row['maxUses'] ?? 0);
    const used = Number(row['used'] ?? 0) || Number(row['usedCount'] ?? 0);
    if (capacity > 0 && used >= capacity) {
      throw new InvalidCodeException('This discount code has been fully redeemed.');
    }
    return { ...row };
  }

  private async _computeQuote(
    event: Record<string, unknown>,
    eventId: string,
    inputItems: QuoteItemInput[],
    discountCodeId: string | undefined,
    excludeBookingId: string | undefined,
    fallbackTierName: string,
  ): Promise<BookingQuote> {
    const rawTiers = (event['ticketTypes'] as Record<string, unknown>[]) ?? [];
    const tiers = rawTiers.map((row) => EventTicket.fromMap(row));
    const aggregated = this._aggregateItems(inputItems, fallbackTierName);
    if (aggregated.length === 0) {
      throw new Error('Select at least one ticket.');
    }

    const totalQuantity = aggregated.reduce((sum, item) => sum + item.quantity, 0);
    const eventCap = Number(event['maxTicketsPerBooking'] ?? 0);
    if (eventCap > 0 && totalQuantity > eventCap) {
      throw new BookingLimitException(
        `You can book at most ${eventCap} ticket${eventCap === 1 ? '' : 's'} per booking.`,
      );
    }

    const items: QuotedItem[] = [];
    for (const agg of aggregated) {
      let unitPrice = 0;
      if (tiers.length > 0) {
        const tier = tiers.find((candidate) => candidate.name === agg.tierName);
        if (!tier) {
          throw new Error(`Unknown ticket type: ${agg.tierName || 'selected'}.`);
        }
        const tierCap = Number(tier.maxPerBooking ?? 0);
        if (tierCap > 0 && agg.quantity > tierCap) {
          throw new BookingLimitException(
            `You can book at most ${tierCap} ${tier.name} ticket${tierCap === 1 ? '' : 's'} per booking.`,
          );
        }
        unitPrice = roundMoney(Math.max(0, tier.effectivePrice));
        const capacity = Number(tier.capacity ?? 0);
        const used = await this._usedForTier(eventId, tier.name, excludeBookingId);
        const remaining = capacity - used;
        if (agg.quantity > remaining) {
          if (remaining <= 0) {
            throw new SoldOutException('This ticket type just sold out. Pick another.');
          }
          throw new SoldOutException(
            `Only ${remaining} ${tier.name} ticket${remaining === 1 ? '' : 's'} left.`,
          );
        }
      }
      items.push({
        tierName: agg.tierName,
        quantity: agg.quantity,
        unitPrice,
        subtotal: roundMoney(unitPrice * agg.quantity),
        attendeeNames: agg.attendeeNames,
      });
    }

    const subtotal = roundMoney(items.reduce((sum, item) => sum + item.subtotal, 0));
    let discountPercent = 0;
    let discountAmount = 0;
    let total = subtotal;
    let appliedDiscountId: string | undefined;

    if (discountCodeId) {
      const discount = await this._validateDiscountForEvent(eventId, discountCodeId);
      discountPercent = Math.min(100, Math.max(0, Number(discount['percentOff'] ?? 0)));
      if (discountPercent > 0) {
        // Whole-GHS floor preserves legacy behaviour (80 @ 10% -> 72).
        total = Math.max(0, Math.floor(subtotal * (1 - discountPercent / 100)));
        discountAmount = roundMoney(Math.max(0, subtotal - total));
      }
      appliedDiscountId = discountCodeId;
    }

    return {
      eventId,
      items,
      quantity: totalQuantity,
      subtotal,
      discountCodeId: appliedDiscountId,
      discountPercent,
      discountAmount,
      total: roundMoney(total),
    };
  }

  /**
   * Backend-authoritative quote: validates tiers/quantities/limits, computes
   * unit prices from the event rows, checks live availability (confirmed +
   * pending holds) and applies an optional discount code by id.
   */
  async quoteBooking({
    eventId,
    items,
    discountCodeId,
    excludeBookingId,
    fallbackTierName = '',
  }: {
    eventId: string;
    items: QuoteItemInput[];
    discountCodeId?: string;
    excludeBookingId?: string;
    fallbackTierName?: string;
  }): Promise<BookingQuote> {
    const event = await readDoc(db.events, eventId);
    if (event == null) throw new Error('Event not found.');
    return this._computeQuote(
      event,
      eventId,
      items,
      discountCodeId,
      excludeBookingId,
      fallbackTierName,
    );
  }

  /**
   * Live remaining capacity per tier (confirmed + pending holds counted), for
   * stepper bounds in the booking UI. The quote/submit path re-validates.
   */
  async availability(
    eventId: string,
  ): Promise<{ tiers: Record<string, number>; maxTicketsPerBooking: number }> {
    const event = await readDoc(db.events, eventId);
    if (event == null) return { tiers: {}, maxTicketsPerBooking: 0 };
    const rawTiers = (event['ticketTypes'] as Record<string, unknown>[]) ?? [];
    const tiers: Record<string, number> = {};
    for (const raw of rawTiers) {
      const tier = EventTicket.fromMap(raw);
      const used = await this._usedForTier(eventId, tier.name);
      tiers[tier.name] = Math.max(0, Number(tier.capacity ?? 0) - used);
    }
    return {
      tiers,
      maxTicketsPerBooking: Math.max(0, Math.floor(Number(event['maxTicketsPerBooking'] ?? 0) || 0)),
    };
  }

  // -------------------------------------------------------------------------
  // Ticket issuance
  // -------------------------------------------------------------------------

  /**
   * Issues one Ticket row per purchased unit inside the caller's transaction.
   * Each ticket gets a unique id, a high-entropy QR verification code and an
   * event-unique sequential seat number (`S-n`).
   */
  private async _issueTickets(params: {
    eventId: string;
    bookingId: string;
    regId: string;
    userId: string;
    fullName: string;
    items: QuotedItem[];
  }): Promise<Ticket[]> {
    const { eventId, bookingId, regId, userId, fullName, items } = params;

    const existingTickets = await db.tickets.where('eventId').equals(eventId).toArray();
    const existingBookings = await db.bookings.where('eventId').equals(eventId).toArray();
    let maxSeat = 0;
    const considerSeat = (value: unknown): void => {
      if (typeof value !== 'string') return;
      const match = /^S-(\d+)$/.exec(value.trim());
      if (match) maxSeat = Math.max(maxSeat, Number(match[1]));
    };
    for (const row of existingTickets) considerSeat(row['seatNumber']);
    for (const row of existingBookings) considerSeat(row['seatNumber']);

    let nextSeat = maxSeat + 1;
    let ticketNumber = 1;
    const createdAt = nowIso();
    const issued: Ticket[] = [];

    for (const item of items) {
      for (let index = 0; index < item.quantity; index++) {
        let ticketId = id('tkt');
        while ((await db.tickets.get(ticketId)) != null) {
          ticketId = id('tkt');
        }
        let qrCode = `qr-${randomHex(32)}`;
        while ((await db.tickets.where('qrCode').equals(qrCode).count()) > 0) {
          qrCode = `qr-${randomHex(32)}`;
        }
        const namedAttendee = (item.attendeeNames[index] ?? '').trim();
        const ticket = new Ticket({
          id: ticketId,
          qrCode,
          bookingId,
          eventId,
          regId,
          userId,
          ticketType: item.tierName,
          holderName: namedAttendee.length > 0 ? namedAttendee : fullName,
          seatNumber: `S-${nextSeat}`,
          price: item.unitPrice,
          ticketNumber,
          status: 'valid',
          checkedIn: false,
          createdAt,
        });
        nextSeat++;
        ticketNumber++;
        await db.tickets.put({ ...ticket.toMap(), id: ticket.id });
        issued.push(ticket);
      }
    }
    return issued;
  }

  private async _redeemDiscount(codeId: string): Promise<void> {
    const row = await db.discountCodes.get(codeId);
    if (row == null) return;
    const current: Record<string, unknown> = { ...row };
    const used =
      (Number(current['used'] ?? 0) || Number(current['usedCount'] ?? 0)) + 1;
    current['used'] = used;
    if (current['usedCount'] !== undefined) current['usedCount'] = used;
    await db.discountCodes.put({ ...current, id: codeId });
  }

  // -------------------------------------------------------------------------
  // Free bookings
  // -------------------------------------------------------------------------

  async confirmFreeBooking({
    regId,
    eventId,
    userId,
    discountCodeId,
    items,
  }: {
    regId: string;
    eventId: string;
    userId: string;
    discountCodeId?: string;
    items?: QuoteItemInput[];
  }): Promise<Booking> {
    const bookingId = id('bkg');

    // Capacity re-check, ticket issuance and discount redemption share one
    // IndexedDB transaction so two simultaneous confirmations cannot oversell.
    await db.transaction(
      'rw',
      db.bookings,
      db.registrations,
      db.events,
      db.tickets,
      db.discountCodes,
      async () => {
        const event = await readDoc(db.events, eventId);
        if (event == null) throw new Error('Event not found.');
        const registration = await readDoc(db.registrations, regId);
        const fallbackTier = (registration?.['ticketType'] as string) ?? '';
        const fullName = ((registration?.['fullName'] as string) ?? '').trim() || 'Attendee';

        const quote = await this._computeQuote(
          event,
          eventId,
          items ?? [],
          discountCodeId,
          undefined,
          fallbackTier,
        );
        if (quote.total > 0) {
          throw new MomoPaymentException('This booking requires payment.');
        }

        const tickets = await this._issueTickets({
          eventId,
          bookingId,
          regId,
          userId,
          fullName,
          items: quote.items,
        });
        const first = tickets[0];
        const bookingRow = new Booking({
          id: bookingId,
          regId,
          eventId,
          userId,
          status: 'confirmed',
          qrCode: first?.qrCode ?? '',
          seatNumber: first?.seatNumber ?? '',
          checkedIn: false,
          items: quote.items,
          ticketIds: tickets.map((ticket) => ticket.id),
          quantity: quote.quantity,
          subtotal: quote.subtotal,
          discountAmount: quote.discountAmount,
          total: quote.total,
          discountCodeId: quote.discountCodeId,
          createdAt: nowIso(),
        });
        await db.bookings.put({ ...bookingRow.toMap(), id: bookingId });
        if (quote.discountCodeId) {
          await this._redeemDiscount(quote.discountCodeId);
        }
      },
    );

    const event = await readDoc(db.events, eventId);
    await this._joinChat(eventId, userId, (event?.['ownerId'] as string) ?? null);

    if (event != null) {
      if ((await db.users.get(userId)) != null) {
        const eventTitle = (event['title'] as string) ?? 'Event';
        await notificationService.saveLocal({
          uid: userId,
          type: 'booking_confirmed',
          title: 'Booking confirmed',
          body: `Your booking for ${eventTitle} is confirmed.`,
          targetType: 'booking',
          targetId: bookingId,
          bookingId,
          eventId,
          referenceId: bookingId,
        });
      }
      void scheduleEventReminder({
        bookingId,
        eventId,
        eventTitle: (event['title'] as string) ?? 'Event',
        eventDate: parseEventDate(event['date']),
        userId,
      });
    }

    const stored = await db.bookings.get(bookingId);
    return Booking.fromMap(bookingId, stored ?? {});
  }

  private async _joinChat(
    eventId: string,
    userId: string,
    ownerId: string | null,
  ): Promise<void> {
    const chats = await db.chats.toArray();
    const existing = chats.find((chat) => chat['eventId'] === eventId);
    if (existing != null) {
      const members = new Set<string>([...((existing['memberIds'] as string[]) ?? []), userId]);
      members.add(userId);
      const memberList = Array.from(members);
      await db.chats.put({
        ...existing,
        memberIds: memberList,
        attendeeIds: memberList,
      });
      return;
    }
    const chatId = id('chat');
    const memberIds = [...(ownerId != null && ownerId.length > 0 ? [ownerId] : []), userId];
    await db.chats.put({
      id: chatId,
      eventId,
      memberIds,
      attendeeIds: memberIds,
      organizerId: ownerId != null && ownerId.length > 0 ? ownerId : userId,
      createdBy: ownerId ?? userId,
      type: 'group',
      readOnly: false,
      lastReadAt: {},
      lastMessage: '',
      lastMessageAt: nowIso(),
      unreadCounts: {},
      isPinned: false,
      isMuted: false,
      isBroadcast: false,
    });
  }

  // -------------------------------------------------------------------------
  // Paid bookings
  // -------------------------------------------------------------------------

  async requestMomoPayment({
    regId,
    eventId,
    userId,
    amount,
    items,
    discountCodeId,
  }: {
    regId: string;
    eventId: string;
    userId: string;
    amount: number;
    items?: QuoteItemInput[];
    discountCodeId?: string;
  }): Promise<MomoPaymentRequest> {
    if (amount <= 0) {
      throw new MomoPaymentException('Invalid payment amount.');
    }

    const paymentId = id('pay');
    const bookingId = id('bkg');

    await db.transaction(
      'rw',
      [db.events, db.registrations, db.bookings, db.tickets, db.payments, db.discountCodes],
      async () => {
        const event = await readDoc(db.events, eventId);
        if (event == null) throw new Error('Event not found.');
        const registration = await readDoc(db.registrations, regId);
        const fallbackTier = (registration?.['ticketType'] as string) ?? '';

        const quote = await this._computeQuote(
          event,
          eventId,
          items ?? [],
          discountCodeId,
          undefined,
          fallbackTier,
        );
        if (Math.abs(amount - quote.total) > 0.005) {
          throw new MomoPaymentException('Invalid payment amount.');
        }

        const bookingRow = new Booking({
          id: bookingId,
          regId,
          eventId,
          userId,
          status: 'pending',
          qrCode: '',
          seatNumber: '',
          checkedIn: false,
          items: quote.items,
          ticketIds: [],
          quantity: quote.quantity,
          subtotal: quote.subtotal,
          discountAmount: quote.discountAmount,
          total: quote.total,
          discountCodeId: quote.discountCodeId,
          createdAt: nowIso(),
        });
        await db.bookings.put({ ...bookingRow.toMap(), id: bookingId });
        await db.payments.put({
          id: paymentId,
          bookingId,
          amount: quote.total,
          momoRef: '',
          platformFee: platformFee(quote.total),
          organizerPayout: organizerPayout(quote.total),
          status: 'pending',
        });
      },
    );

    // SIMULATED: MoMo approval resolves locally after a 4-6 s delay (~90 % success).
    this.resolveMomoPaymentSimulated(paymentId, bookingId);

    return { paymentId, bookingId, status: 'pending' };
  }

  resolveMomoPaymentSimulated(paymentId: string, bookingId: string): void {
    // SIMULATED: MoMo gateway callback — runs entirely in memory, no network calls.
    void this._resolveMomo(paymentId, bookingId, { randomOutcome: true });
  }

  forceResolveMomoPayment(
    paymentId: string,
    bookingId: string,
    { success }: { success: boolean },
  ): void {
    // SIMULATED: dev-only forced MoMo resolution — runs entirely in memory, no network calls.
    void this._resolveMomo(paymentId, bookingId, {
      randomOutcome: false,
      forceSuccess: success,
    });
  }

  /**
   * Moves a failed (or stale) payment attempt back to pending after
   * re-validating stock, price and discount so the attendee can retry from
   * the payment screen without losing their selection.
   */
  async reopenMomoPayment(paymentId: string, bookingId: string): Promise<MomoPaymentRequest> {
    await db.transaction(
      'rw',
      [db.events, db.registrations, db.bookings, db.tickets, db.payments, db.discountCodes],
      async () => {
        const bookingRow = await db.bookings.get(bookingId);
        const paymentRow = await db.payments.get(paymentId);
        if (bookingRow == null || paymentRow == null) {
          throw new Error('Payment request not found.');
        }
        if (bookingRow['status'] === 'confirmed' && paymentRow['status'] === 'success') return;
        if (bookingRow['status'] === 'cancelled') {
          throw new MomoPaymentException('This booking has been cancelled.');
        }
        if (bookingRow['status'] === 'pending' && paymentRow['status'] === 'pending') return;

        const eventId = String(bookingRow['eventId'] ?? '');
        const event = await readDoc(db.events, eventId);
        if (event == null) throw new Error('Event not found.');
        const regId = String(bookingRow['regId'] ?? '');
        const registration = regId ? await readDoc(db.registrations, regId) : null;
        const fallbackTier = (registration?.['ticketType'] as string) ?? '';
        const storedItems = storedItemsFromBookingRow(bookingRow);
        const discountCodeId =
          typeof bookingRow['discountCodeId'] === 'string' && bookingRow['discountCodeId'].length > 0
            ? (bookingRow['discountCodeId'] as string)
            : undefined;

        const quote = await this._computeQuote(
          event,
          eventId,
          storedItems,
          discountCodeId,
          bookingId,
          fallbackTier,
        );
        if (quote.total <= 0) {
          throw new MomoPaymentException('Invalid payment amount.');
        }

        await db.bookings.put({ ...bookingRow, id: bookingId, status: 'pending' });
        await db.payments.put({
          ...paymentRow,
          id: paymentId,
          bookingId,
          status: 'pending',
          momoRef: '',
          amount: quote.total,
          platformFee: platformFee(quote.total),
          organizerPayout: organizerPayout(quote.total),
        });
      },
    );
    return { paymentId, bookingId, status: 'pending' };
  }

  private async _resolveMomo(
    paymentId: string,
    bookingId: string,
    { randomOutcome, forceSuccess = true }: { randomOutcome: boolean; forceSuccess?: boolean },
  ): Promise<void> {
    await sleep(randomOutcome ? (4 + Math.floor(Math.random() * 3)) * 1000 : 0);
    const preBooking = await db.bookings.get(bookingId);
    if (preBooking == null) return;
    const prePayment = await db.payments.get(paymentId);

    // Idempotent: already settled successfully, or cancelled meanwhile.
    if (preBooking['status'] === 'cancelled') return;
    if (preBooking['status'] === 'confirmed' && prePayment?.['status'] === 'success') return;

    const success = randomOutcome ? Math.floor(Math.random() * 10) < 9 : forceSuccess;

    if (!success) {
      await db.transaction('rw', db.bookings, db.payments, async () => {
        const bookingRow = await db.bookings.get(bookingId);
        const paymentRow = (await db.payments.get(paymentId)) ?? {};
        if (bookingRow == null) return;
        if (bookingRow['status'] !== 'confirmed' && bookingRow['status'] !== 'cancelled') {
          await db.bookings.put({ ...bookingRow, id: bookingId, status: 'payment_failed' });
        }
        if (paymentRow['status'] !== 'success' && paymentRow['status'] !== 'refunded') {
          await db.payments.put({ ...paymentRow, id: paymentId, status: 'failed' });
        }
      });
      return;
    }

    let confirmedEventId = '';
    let confirmedUserId = '';
    let confirmed = false;

    try {
      await db.transaction(
        'rw',
        [db.events, db.registrations, db.bookings, db.tickets, db.payments, db.discountCodes],
        async () => {
          const bookingRow = await db.bookings.get(bookingId);
          if (bookingRow == null) return;
          const paymentRow = (await db.payments.get(paymentId)) ?? {};

          if (bookingRow['status'] === 'cancelled') return;
          if (bookingRow['status'] === 'confirmed' && paymentRow['status'] === 'success') return;

          const eventId = String(bookingRow['eventId'] ?? '');
          const userId = String(bookingRow['userId'] ?? '');
          const event = await readDoc(db.events, eventId);
          if (event == null) throw new Error('Event not found.');

          const regId = String(bookingRow['regId'] ?? '');
          const registration = regId ? await readDoc(db.registrations, regId) : null;
          const fullName = ((registration?.['fullName'] as string) ?? '').trim() || 'Attendee';
          const fallbackTier = (registration?.['ticketType'] as string) ?? '';
          const storedItems = storedItemsFromBookingRow(bookingRow);
          const discountCodeId =
            typeof bookingRow['discountCodeId'] === 'string' &&
            bookingRow['discountCodeId'].length > 0
              ? (bookingRow['discountCodeId'] as string)
              : undefined;

          const quote = await this._computeQuote(
            event,
            eventId,
            storedItems,
            discountCodeId,
            bookingId,
            fallbackTier,
          );
          if (quote.total <= 0) {
            throw new MomoPaymentException('Invalid payment amount.');
          }
          const paidAmount = Number(paymentRow['amount'] ?? 0);
          if (Math.abs(paidAmount - quote.total) > 0.005) {
            throw new MomoPaymentException('Invalid payment amount.');
          }

          const alreadyIssued = await db.tickets.where('bookingId').equals(bookingId).toArray();
          if (alreadyIssued.length > 0) {
            throw new Error('Tickets have already been issued for this booking.');
          }

          const tickets = await this._issueTickets({
            eventId,
            bookingId,
            regId,
            userId,
            fullName,
            items: quote.items,
          });
          const first = tickets[0];

          await db.bookings.put({
            ...bookingRow,
            id: bookingId,
            status: 'confirmed',
            items: quote.items,
            ticketIds: tickets.map((ticket) => ticket.id),
            quantity: quote.quantity,
            subtotal: quote.subtotal,
            discountAmount: quote.discountAmount,
            total: quote.total,
            ...(quote.discountCodeId ? { discountCodeId: quote.discountCodeId } : {}),
            qrCode: first?.qrCode ?? '',
            seatNumber: first?.seatNumber ?? '',
            checkedIn: false,
            createdAt: bookingRow['createdAt'] ?? nowIso(),
          });
          await db.payments.put({
            ...paymentRow,
            id: paymentId,
            bookingId,
            status: 'success',
            momoRef: `SIM-${id('sim')}`,
            amount: quote.total,
            platformFee: platformFee(quote.total),
            organizerPayout: organizerPayout(quote.total),
          });

          if (quote.discountCodeId) {
            await this._redeemDiscount(quote.discountCodeId);
          }

          confirmedEventId = eventId;
          confirmedUserId = userId;
          confirmed = true;
        },
      );
    } catch {
      // Any integrity failure (stock race, tampered amount, invalid discount)
      // fails safely: no tickets survive and the attempt is marked failed.
      try {
        await db.transaction('rw', db.bookings, db.payments, db.tickets, async () => {
          const bookingRow = await db.bookings.get(bookingId);
          const paymentRow = (await db.payments.get(paymentId)) ?? {};
          if (
            bookingRow != null &&
            bookingRow['status'] !== 'confirmed' &&
            bookingRow['status'] !== 'cancelled'
          ) {
            await db.bookings.put({ ...bookingRow, id: bookingId, status: 'payment_failed' });
          }
          if (paymentRow['status'] !== 'success' && paymentRow['status'] !== 'refunded') {
            await db.payments.put({ ...paymentRow, id: paymentId, status: 'failed' });
          }
          const stray = await db.tickets.where('bookingId').equals(bookingId).toArray();
          for (const row of stray) {
            const ticketId = String(row['id'] ?? '');
            if (ticketId.length > 0) await db.tickets.delete(ticketId);
          }
        });
      } catch {
        // Best-effort cleanup.
      }
      return;
    }

    if (confirmed) {
      const event = await readDoc(db.events, confirmedEventId);
      await this._joinChat(confirmedEventId, confirmedUserId, (event?.['ownerId'] as string) ?? null);
      if (event != null && (await db.users.get(confirmedUserId)) != null) {
        const eventTitle = (event['title'] as string) ?? 'Event';
        await notificationService.saveLocal({
          uid: confirmedUserId,
          type: 'booking_confirmed',
          title: 'Booking confirmed',
          body: `Your booking for ${eventTitle} is confirmed.`,
          targetType: 'booking',
          targetId: bookingId,
          bookingId,
          eventId: confirmedEventId,
          referenceId: bookingId,
        });
      }
      if (event != null) {
        void scheduleEventReminder({
          bookingId,
          eventId: confirmedEventId,
          eventTitle: (event['title'] as string) ?? 'Event',
          eventDate: parseEventDate(event['date']),
          userId: confirmedUserId,
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Queries
  // -------------------------------------------------------------------------

  bookingsForEvent(eventId: string): Observable<Booking[]> {
    return liveQuery(async () => {
      const rows = await db.bookings.toArray();
      return rows
        .filter((booking) => booking['eventId'] === eventId)
        .map((booking) => Booking.fromMap((booking.id as string) ?? '', booking));
    });
  }

  bookingsForUser(userId: string): Observable<Booking[]> {
    return liveQuery(async () => {
      const rows = await db.bookings.toArray();
      return rows
        .filter((booking) => booking['userId'] === userId)
        .map((booking) => Booking.fromMap((booking.id as string) ?? '', booking));
    });
  }

  /** Individual ticket rows for a booking, with legacy single-ticket synthesis. */
  async ticketsForBooking(bookingId: string): Promise<Ticket[]> {
    const rows = await db.tickets.where('bookingId').equals(bookingId).toArray();
    if (rows.length > 0) {
      return rows
        .map((row) => Ticket.fromMap(String(row['id'] ?? ''), row))
        .sort(
          (a, b) => a.ticketNumber - b.ticketNumber || a.createdAt.localeCompare(b.createdAt),
        );
    }
    const bookingRow = await readDoc(db.bookings, bookingId);
    if (bookingRow == null || bookingRow['status'] !== 'confirmed') return [];
    return [await this._synthesizeLegacyTicket(bookingId, bookingRow)];
  }

  /** All individual tickets for an event (issued rows + legacy confirmed bookings). */
  async ticketsForEvent(eventId: string): Promise<Ticket[]> {
    const rows = await db.tickets.where('eventId').equals(eventId).toArray();
    const tickets = rows.map((row) => Ticket.fromMap(String(row['id'] ?? ''), row));
    const bookingsWithTickets = new Set(tickets.map((ticket) => ticket.bookingId));
    const bookingRows = await db.bookings.where('eventId').equals(eventId).toArray();
    for (const row of bookingRows) {
      if (row['status'] !== 'confirmed') continue;
      const bookingId = String(row['id'] ?? '');
      if (bookingId.length === 0 || bookingsWithTickets.has(bookingId)) continue;
      tickets.push(await this._synthesizeLegacyTicket(bookingId, row));
    }
    return tickets.sort(
      (a, b) => a.bookingId.localeCompare(b.bookingId) || a.ticketNumber - b.ticketNumber,
    );
  }

  private async _synthesizeLegacyTicket(
    bookingId: string,
    bookingRow: Record<string, unknown>,
  ): Promise<Ticket> {
    const regId = String(bookingRow['regId'] ?? '');
    const reg = regId ? await readDoc(db.registrations, regId) : null;
    const qrCode = String(bookingRow['qrCode'] ?? '') || `qr-legacy-${bookingId}`;
    return new Ticket({
      id: `tkt-legacy-${bookingId}`,
      qrCode,
      bookingId,
      eventId: String(bookingRow['eventId'] ?? ''),
      regId,
      userId: String(bookingRow['userId'] ?? ''),
      ticketType: String(reg?.['ticketType'] ?? 'General'),
      holderName: String(reg?.['fullName'] ?? 'Attendee'),
      seatNumber: String(bookingRow['seatNumber'] ?? ''),
      price: 0,
      ticketNumber: 1,
      status: 'valid',
      checkedIn: bookingRow['checkedIn'] === true,
      checkedInAt: parseDate(bookingRow['checkedInAt']) ?? undefined,
      createdAt: String(bookingRow['createdAt'] ?? ''),
    });
  }

  // -------------------------------------------------------------------------
  // Check-in
  // -------------------------------------------------------------------------

  private async _checkInTicketRow(row: Record<string, unknown>): Promise<CheckInResult> {
    const ticketId = String(row['id'] ?? '');
    const bookingId = String(row['bookingId'] ?? '');
    const bookingRow = bookingId.length > 0 ? await db.bookings.get(bookingId) : undefined;
    const bookingStatus = String(bookingRow?.['status'] ?? 'pending');
    if (bookingStatus !== 'confirmed' || bookingRow == null) {
      throw new CheckInException(
        'invalid_status',
        `This booking is not confirmed (${bookingStatus}).`,
      );
    }
    const ticket = Ticket.fromMap(ticketId, row);
    if (ticket.status !== 'valid') {
      throw new CheckInException('invalid_status', `This ticket is not valid (${ticket.status}).`);
    }
    if (ticket.checkedIn) {
      throw new CheckInException('already_checked_in', 'This ticket has already been scanned.');
    }

    const stamp = nowIso();
    await db.transaction('rw', db.tickets, db.bookings, async () => {
      await db.tickets.put({ ...row, id: ticketId, checkedIn: true, checkedInAt: stamp });
      const siblings = await db.tickets.where('bookingId').equals(bookingId).toArray();
      const validSiblings = siblings
        .map((sibling) => Ticket.fromMap(String(sibling['id'] ?? ''), sibling))
        .filter((sibling) => sibling.status === 'valid');
      const allChecked =
        validSiblings.length > 0 &&
        validSiblings.every((sibling) => sibling.checkedIn || sibling.id === ticketId);
      if (allChecked) {
        await db.bookings.put({
          ...(bookingRow as Record<string, unknown>),
          id: bookingId,
          checkedIn: true,
          checkedInAt: stamp,
        });
      }
    });

    return {
      success: true,
      fullName: ticket.holderName || 'Attendee',
      seatNumber: ticket.seatNumber,
    };
  }

  private async _checkInLegacyBooking(
    foundBooking: Booking,
    foundBookingId: string,
  ): Promise<CheckInResult> {
    if (foundBooking.status !== 'confirmed') {
      throw new CheckInException(
        'invalid_status',
        `This booking is not confirmed (${foundBooking.status}).`,
      );
    }
    if (foundBooking.checkedIn) {
      throw new CheckInException('already_checked_in', 'This ticket has already been scanned.');
    }
    await db.bookings.put({
      ...foundBooking.toMap(),
      id: foundBookingId,
      checkedIn: true,
      checkedInAt: nowIso(),
    });
    const reg = await readDoc(db.registrations, foundBooking.regId);
    const fullName = (reg?.['fullName'] as string) ?? 'Attendee';
    return {
      success: true,
      fullName,
      seatNumber: foundBooking.seatNumber,
    };
  }

  async checkIn({
    eventId,
    scannedCode,
  }: {
    eventId: string;
    scannedCode: string;
  }): Promise<CheckInResult> {
    const ticketRow = await db.tickets.where('qrCode').equals(scannedCode).first();
    if (ticketRow != null && String(ticketRow['eventId'] ?? '') === eventId) {
      return this._checkInTicketRow(ticketRow);
    }

    const rows = await db.bookings.toArray();
    let foundBooking: Booking | null = null;
    let foundBookingId: string | null = null;
    for (const row of rows) {
      if (row['qrCode'] === scannedCode && row['eventId'] === eventId) {
        foundBooking = Booking.fromMap((row.id as string) ?? '', row);
        foundBookingId = (row.id as string) ?? null;
        break;
      }
    }

    if (foundBooking == null || foundBookingId == null) {
      throw new CheckInException('not_found', 'No booking found for this QR code.');
    }

    return this._checkInLegacyBooking(foundBooking, foundBookingId);
  }

  async checkInBySeat({
    eventId,
    seatNumber,
  }: {
    eventId: string;
    seatNumber: string;
  }): Promise<CheckInResult> {
    const ticketRows = await db.tickets.where('seatNumber').equals(seatNumber).toArray();
    const match = ticketRows.find((row) => String(row['eventId'] ?? '') === eventId);
    if (match != null) {
      return this._checkInTicketRow(match);
    }

    const rows = await db.bookings.toArray();
    let foundBooking: Booking | null = null;
    let foundBookingId: string | null = null;
    for (const row of rows) {
      if (row['seatNumber'] === seatNumber && row['eventId'] === eventId) {
        foundBooking = Booking.fromMap((row.id as string) ?? '', row);
        foundBookingId = (row.id as string) ?? null;
        break;
      }
    }

    if (foundBooking == null || foundBookingId == null) {
      throw new CheckInException(
        'not_found',
        `No booking found for seat ${seatNumber}.`,
      );
    }

    return this._checkInLegacyBooking(foundBooking, foundBookingId);
  }

  async addInvitedGuest(
    guest: InvitedGuest & { bookingId?: string; joinedChat?: boolean },
  ): Promise<string> {
    const guestId = id('inv');
    await db.invitedGuests.put({
      ...guest.toMap(),
      id: guestId,
      bookingId: guest.bookingId ?? '',
      joinedChat: guest.joinedChat ?? false,
    });
    return guestId;
  }

  invitedGuestsForBooking(bookingId: string): Observable<InvitedGuest[]> {
    return liveQuery(async () => {
      const rows = await db.invitedGuests.toArray();
      return rows
        .filter((entry) => entry['bookingId'] === bookingId)
        .map((entry) => InvitedGuest.fromMap((entry.id as string) ?? '', entry));
    });
  }
}
