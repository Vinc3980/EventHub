import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../db/db';
import { DiscountCode, Event, EventTicket, Registration } from '../../models';
import { firstValue, putBooking, putEvent, putRegistration } from '../../test/helpers';
import { resetDatabase } from '../../test/setup';
import { DiscountService } from '../discountService';
import {
  BookingLimitException,
  CheckInException,
  MomoPaymentException,
  RegistrationService,
  SoldOutException,
} from '../registrationService';

async function putFullEvent(seed: {
  id: string;
  ticketTypes: EventTicket[];
  maxTicketsPerBooking?: number;
  title?: string;
}): Promise<string> {
  const event = new Event({
    id: seed.id,
    ownerId: 'org-1',
    title: seed.title ?? 'Ticketed Event',
    category: 'concert',
    date: new Date(Date.now() + 60 * 86_400_000),
    status: 'published',
    ticketTypes: seed.ticketTypes,
    maxTicketsPerBooking: seed.maxTicketsPerBooking,
    venue: 'Accra Arena',
  });
  await db.events.put({ ...event.toMap(), id: seed.id });
  return seed.id;
}

function registration(eventId: string, userId: string, fullName: string, ticketType = 'Regular'): Registration {
  return new Registration({
    id: '',
    eventId,
    userId,
    fullName,
    ticketType,
    invitedGuestCount: 0,
    phone: '0245550134',
    gender: 'Female',
    attendeeType: 'Guest',
  });
}

async function registrationId(eventId: string, userId: string, fullName: string, ticketType = 'Regular'): Promise<string> {
  return service.submitRegistration(registration(eventId, userId, fullName, ticketType));
}

const service = new RegistrationService();
const discountService = new DiscountService();

describe('RegistrationService — multi-ticket booking', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  // -------------------------------------------------------------------------
  // Quotes and availability
  // -------------------------------------------------------------------------

  it('quotes single-tier and mixed-tier bookings from backend prices', async () => {
    await putFullEvent({
      id: 'evt-quote',
      ticketTypes: [
        new EventTicket({ name: 'Regular', price: 80, capacity: 10 }),
        new EventTicket({ name: 'VIP', price: 150, capacity: 5 }),
      ],
    });

    const single = await service.quoteBooking({
      eventId: 'evt-quote',
      items: [{ tierName: 'Regular', quantity: 3 }],
    });
    expect(single.quantity).toBe(3);
    expect(single.subtotal).toBe(240);
    expect(single.total).toBe(240);
    expect(single.items).toEqual([
      { tierName: 'Regular', quantity: 3, unitPrice: 80, subtotal: 240, attendeeNames: ['', '', ''] },
    ]);

    const mixed = await service.quoteBooking({
      eventId: 'evt-quote',
      items: [
        { tierName: 'Regular', quantity: 2, attendeeNames: ['Ama', ''] },
        { tierName: 'VIP', quantity: 1, attendeeNames: ['Kofi'] },
      ],
    });
    expect(mixed.quantity).toBe(3);
    expect(mixed.items.map((item) => [item.tierName, item.quantity, item.unitPrice, item.subtotal])).toEqual([
      ['Regular', 2, 80, 160],
      ['VIP', 1, 150, 150],
    ]);
    expect(mixed.items[0].attendeeNames).toEqual(['Ama', '']);
    expect(mixed.subtotal).toBe(310);
    expect(mixed.total).toBe(310);
  });

  it('rejects invalid quantities, unknown tiers, caps, and insufficient stock', async () => {
    await putFullEvent({
      id: 'evt-limits',
      maxTicketsPerBooking: 4,
      ticketTypes: [
        new EventTicket({ name: 'Regular', price: 50, capacity: 3, maxPerBooking: 2 }),
        new EventTicket({ name: 'VIP', price: 120, capacity: 1 }),
      ],
    });

    await expect(
      service.quoteBooking({ eventId: 'evt-limits', items: [{ tierName: 'Regular', quantity: 0 }] }),
    ).rejects.toThrow('Invalid ticket quantity.');
    await expect(
      service.quoteBooking({ eventId: 'evt-limits', items: [{ tierName: 'Regular', quantity: 1.5 }] }),
    ).rejects.toThrow('Invalid ticket quantity.');
    await expect(
      service.quoteBooking({ eventId: 'evt-limits', items: [{ tierName: 'Nope', quantity: 1 }] }),
    ).rejects.toThrow('Unknown ticket type: Nope.');

    const tierCap = await service
      .quoteBooking({ eventId: 'evt-limits', items: [{ tierName: 'Regular', quantity: 3 }] })
      .then(() => null, (err: unknown) => err);
    expect(tierCap).toBeInstanceOf(BookingLimitException);
    expect((tierCap as Error).message).toBe('You can book at most 2 Regular tickets per booking.');

    // 2 Regular + 3 VIP exceeds the event cap of 4 even though per-tier stock allows checking the sum.
    const eventCap = await service
      .quoteBooking({
        eventId: 'evt-limits',
        items: [
          { tierName: 'Regular', quantity: 2 },
          { tierName: 'VIP', quantity: 3 },
        ],
      })
      .then(() => null, (err: unknown) => err);
    expect(eventCap).toBeInstanceOf(BookingLimitException);
    expect((eventCap as Error).message).toBe('You can book at most 4 tickets per booking.');

    const stock = await service
      .quoteBooking({ eventId: 'evt-limits', items: [{ tierName: 'VIP', quantity: 2 }] })
      .then(() => null, (err: unknown) => err);
    expect(stock).toBeInstanceOf(SoldOutException);
    expect((stock as Error).message).toBe('Only 1 VIP ticket left.');

    // Selling the only VIP seat then quoting again reports sold out.
    await db.bookings.put({
      id: 'bkg-hold',
      eventId: 'evt-limits',
      regId: 'reg-hold',
      userId: 'u-hold',
      status: 'confirmed',
      items: [{ tierName: 'VIP', quantity: 1, unitPrice: 120, subtotal: 120, attendeeNames: [''] }],
      createdAt: new Date().toISOString(),
    });
    const soldOut = await service
      .quoteBooking({ eventId: 'evt-limits', items: [{ tierName: 'VIP', quantity: 1 }] })
      .then(() => null, (err: unknown) => err);
    expect(soldOut).toBeInstanceOf(SoldOutException);
    expect((soldOut as Error).message).toBe('This ticket type just sold out. Pick another.');

    const availability = await service.availability('evt-limits');
    expect(availability).toEqual({
      tiers: { Regular: 3, VIP: 0 },
      maxTicketsPerBooking: 4,
    });
  });

  it('applies discount codes by id authoritatively in the quote', async () => {
    await putFullEvent({
      id: 'evt-disc',
      ticketTypes: [new EventTicket({ name: 'Regular', price: 80, capacity: 10 })],
    });
    const codeId = await discountService.createCode(
      new DiscountCode({ id: '', eventId: 'evt-disc', code: 'TEN', percentOff: 10, capacity: 2 }),
    );

    const quote = await service.quoteBooking({
      eventId: 'evt-disc',
      items: [{ tierName: 'Regular', quantity: 1 }],
      discountCodeId: codeId,
    });
    expect(quote.subtotal).toBe(80);
    expect(quote.discountPercent).toBe(10);
    expect(quote.discountAmount).toBe(8);
    expect(quote.total).toBe(72);
    expect(quote.discountCodeId).toBe(codeId);
    // Quoting never redeems the code.
    expect((await db.discountCodes.get(codeId))?.used).toBe(0);

    // A code from a different event is rejected server-side.
    await putFullEvent({
      id: 'evt-other',
      ticketTypes: [new EventTicket({ name: 'Regular', price: 80, capacity: 10 })],
    });
    await expect(
      service.quoteBooking({
        eventId: 'evt-other',
        items: [{ tierName: 'Regular', quantity: 1 }],
        discountCodeId: codeId,
      }),
    ).rejects.toThrow('Invalid discount code.');
  });

  // -------------------------------------------------------------------------
  // Free multi-ticket issuance
  // -------------------------------------------------------------------------

  it('issues one ticket per unit for a mixed-tier free booking with attendee names', async () => {
    await putFullEvent({
      id: 'evt-free-multi',
      title: 'Community Night',
      ticketTypes: [
        new EventTicket({ name: 'Regular', price: 0, capacity: 4 }),
        new EventTicket({ name: 'VIP', price: 0, capacity: 2 }),
      ],
    });
    const regId = await registrationId('evt-free-multi', 'u-free', 'Ama Mensah', 'Regular');

    const booking = await service.confirmFreeBooking({
      regId,
      eventId: 'evt-free-multi',
      userId: 'u-free',
      items: [
        { tierName: 'Regular', quantity: 2, attendeeNames: ['Ama Mensah', 'Kojo Mensah'] },
        { tierName: 'VIP', quantity: 1, attendeeNames: [''] },
      ],
    });

    expect(booking.status).toBe('confirmed');
    expect(booking.quantity).toBe(3);
    expect(booking.subtotal).toBe(0);
    expect(booking.total).toBe(0);
    expect(booking.ticketIds).toHaveLength(3);
    expect(booking.items.map((item) => [item.tierName, item.quantity])).toEqual([
      ['Regular', 2],
      ['VIP', 1],
    ]);

    const tickets = await service.ticketsForBooking(booking.id);
    expect(tickets).toHaveLength(3);
    expect(tickets.map((ticket) => ticket.ticketNumber)).toEqual([1, 2, 3]);
    expect(tickets.map((ticket) => ticket.ticketType)).toEqual(['Regular', 'Regular', 'VIP']);
    expect(tickets.map((ticket) => ticket.holderName)).toEqual(['Ama Mensah', 'Kojo Mensah', 'Ama Mensah']);
    expect(tickets.map((ticket) => ticket.seatNumber)).toEqual(['S-1', 'S-2', 'S-3']);
    expect(new Set(tickets.map((ticket) => ticket.id)).size).toBe(3);
    expect(new Set(tickets.map((ticket) => ticket.qrCode)).size).toBe(3);
    for (const ticket of tickets) {
      expect(ticket.qrCode).toMatch(/^qr-[0-9a-f]{32}$/);
      expect(ticket.bookingId).toBe(booking.id);
      expect(ticket.eventId).toBe('evt-free-multi');
      expect(ticket.regId).toBe(regId);
      expect(ticket.userId).toBe('u-free');
      expect(ticket.status).toBe('valid');
    }
    expect(booking.ticketIds).toEqual(tickets.map((ticket) => ticket.id));
    // The booking's top-level QR is the first ticket's QR, never a booking-only secret.
    expect(booking.qrCode).toBe(tickets[0].qrCode);
    expect(booking.seatNumber).toBe(tickets[0].seatNumber);

    // Capacity reflects all units from pending/confirmed bookings.
    const availability = await service.availability('evt-free-multi');
    expect(availability.tiers).toEqual({ Regular: 2, VIP: 1 });

    // A second booking continues the event-wide seat sequence.
    const secondReg = await registrationId('evt-free-multi', 'u-free2', 'Adjoa Owusu', 'VIP');
    const second = await service.confirmFreeBooking({
      regId: secondReg,
      eventId: 'evt-free-multi',
      userId: 'u-free2',
      items: [{ tierName: 'VIP', quantity: 1 }],
    });
    const secondTickets = await service.ticketsForBooking(second.id);
    expect(secondTickets[0].seatNumber).toBe('S-4');
    expect(secondTickets[0].holderName).toBe('Adjoa Owusu');
  });

  // -------------------------------------------------------------------------
  // Paid multi-ticket issuance & integrity
  // -------------------------------------------------------------------------

  it('rejects tampered payment amounts and holds stock while pending', async () => {
    await putFullEvent({
      id: 'evt-paid-multi',
      ticketTypes: [
        new EventTicket({ name: 'Regular', price: 80, capacity: 4 }),
        new EventTicket({ name: 'VIP', price: 150, capacity: 2 }),
      ],
    });
    const regId = await registrationId('evt-paid-multi', 'u-paid', 'Kofi Boateng');

    const items = [
      { tierName: 'Regular', quantity: 2, attendeeNames: ['Kofi Boateng', 'Yaw Boateng'] },
      { tierName: 'VIP', quantity: 1, attendeeNames: ['Esi Boateng'] },
    ];
    const expectedTotal = 80 * 2 + 150;

    // Tampered / underpaid amount is rejected before creating a pending booking.
    await expect(
      service.requestMomoPayment({
        regId,
        eventId: 'evt-paid-multi',
        userId: 'u-paid',
        amount: 10,
        items,
      }),
    ).rejects.toThrow('Invalid payment amount.');
    expect(await db.bookings.count()).toBe(0);
    expect(await db.payments.count()).toBe(0);

    // Overpaying is also rejected.
    await expect(
      service.requestMomoPayment({
        regId,
        eventId: 'evt-paid-multi',
        userId: 'u-paid',
        amount: expectedTotal + 5,
        items,
      }),
    ).rejects.toThrow('Invalid payment amount.');

    const request = await service.requestMomoPayment({
      regId,
      eventId: 'evt-paid-multi',
      userId: 'u-paid',
      amount: expectedTotal,
      items,
    });
    const payment = await db.payments.get(request.paymentId);
    expect(payment?.amount).toBe(310);
    expect(payment?.status).toBe('pending');

    const pendingBooking = await db.bookings.get(request.bookingId);
    expect(pendingBooking?.status).toBe('pending');
    expect(pendingBooking?.quantity).toBe(3);
    expect(pendingBooking?.items).toHaveLength(2);
    expect(pendingBooking?.ticketIds).toEqual([]);
    expect(await db.tickets.where('bookingId').equals(request.bookingId).count()).toBe(0);

    // Pending holds reduce availability immediately so another buyer cannot oversell.
    expect((await service.availability('evt-paid-multi')).tiers).toEqual({ Regular: 2, VIP: 1 });
    await expect(
      service.quoteBooking({
        eventId: 'evt-paid-multi',
        items: [{ tierName: 'Regular', quantity: 3 }],
      }),
    ).rejects.toBeInstanceOf(SoldOutException);

    // Successful resolution issues exactly one ticket per unit and confirms the payment.
    service.forceResolveMomoPayment(request.paymentId, request.bookingId, { success: true });
    await vi.waitFor(
      async () => {
        expect((await db.bookings.get(request.bookingId))?.status).toBe('confirmed');
        expect((await db.payments.get(request.paymentId))?.status).toBe('success');
      },
      { timeout: 3000, interval: 20 },
    );

    const booking = (await firstValue(service.bookingsForUser('u-paid')))[0];
    expect(booking.total).toBe(310);
    expect(booking.subtotal).toBe(310);
    expect(booking.ticketIds).toHaveLength(3);

    const tickets = await service.ticketsForBooking(booking.id);
    expect(tickets).toHaveLength(3);
    expect(tickets.map((ticket) => ticket.ticketType)).toEqual(['Regular', 'Regular', 'VIP']);
    expect(tickets.map((ticket) => ticket.holderName)).toEqual(['Kofi Boateng', 'Yaw Boateng', 'Esi Boateng']);
    expect(tickets.map((ticket) => ticket.price)).toEqual([80, 80, 150]);
    expect(booking.ticketIds).toEqual(tickets.map((ticket) => ticket.id));

    const paid = await db.payments.get(request.paymentId);
    expect(paid?.amount).toBe(310);
    expect(paid?.platformFee).toBe(6.2);
    expect(paid?.organizerPayout).toBe(303.8);
    expect(String(paid?.momoRef)).toMatch(/^SIM-/);
    expect((await service.availability('evt-paid-multi')).tiers).toEqual({ Regular: 2, VIP: 1 });
  }, 15_000);

  it('fails safely with no tickets, releases stock, and supports retry + idempotent resolution', async () => {
    await putFullEvent({
      id: 'evt-retry',
      ticketTypes: [
        new EventTicket({ name: 'Regular', price: 80, capacity: 4 }),
        new EventTicket({ name: 'VIP', price: 150, capacity: 2 }),
      ],
    });
    const regId = await registrationId('evt-retry', 'u-retry', 'Nana Retry');
    const items = [
      { tierName: 'Regular', quantity: 2 },
      { tierName: 'VIP', quantity: 1 },
    ];

    const request = await service.requestMomoPayment({
      regId,
      eventId: 'evt-retry',
      userId: 'u-retry',
      amount: 310,
      items,
    });
    expect((await service.availability('evt-retry')).tiers).toEqual({ Regular: 2, VIP: 1 });

    service.forceResolveMomoPayment(request.paymentId, request.bookingId, { success: false });
    await vi.waitFor(
      async () => {
        expect((await db.bookings.get(request.bookingId))?.status).toBe('payment_failed');
        expect((await db.payments.get(request.paymentId))?.status).toBe('failed');
      },
      { timeout: 3000, interval: 20 },
    );

    // No valid tickets are ever issued for a failed payment.
    expect(await db.tickets.count()).toBe(0);
    expect(await service.ticketsForBooking(request.bookingId)).toEqual([]);
    // Failed attempts release their hold.
    expect((await service.availability('evt-retry')).tiers).toEqual({ Regular: 4, VIP: 2 });

    // Retry re-validates the stored items/price and reopens the pending attempt.
    const reopened = await service.reopenMomoPayment(request.paymentId, request.bookingId);
    expect(reopened).toEqual({
      paymentId: request.paymentId,
      bookingId: request.bookingId,
      status: 'pending',
    });
    expect((await db.bookings.get(request.bookingId))?.status).toBe('pending');
    expect((await db.payments.get(request.paymentId))?.status).toBe('pending');
    expect((await service.availability('evt-retry')).tiers).toEqual({ Regular: 2, VIP: 1 });

    service.forceResolveMomoPayment(request.paymentId, request.bookingId, { success: true });
    await vi.waitFor(
      async () => {
        expect((await db.bookings.get(request.bookingId))?.status).toBe('confirmed');
        expect((await db.payments.get(request.paymentId))?.status).toBe('success');
      },
      { timeout: 3000, interval: 20 },
    );
    expect(await db.tickets.where('bookingId').equals(request.bookingId).count()).toBe(3);

    // Resolving the same payment again is idempotent: no duplicate tickets.
    service.forceResolveMomoPayment(request.paymentId, request.bookingId, { success: true });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(await db.tickets.where('bookingId').equals(request.bookingId).count()).toBe(3);
    expect((await db.bookings.get(request.bookingId))?.ticketIds).toHaveLength(3);
    expect((await service.availability('evt-retry')).tiers).toEqual({ Regular: 2, VIP: 1 });
  }, 15_000);

  it('reopening fails when stock was consumed instead of overselling, and never issues tickets', async () => {
    await putFullEvent({
      id: 'evt-restock',
      ticketTypes: [new EventTicket({ name: 'Regular', price: 80, capacity: 2 })],
    });
    const regA = await registrationId('evt-restock', 'u-a', 'Ama A');
    const regB = await registrationId('evt-restock', 'u-b', 'Kofi B');

    const first = await service.requestMomoPayment({
      regId: regA,
      eventId: 'evt-restock',
      userId: 'u-a',
      amount: 160,
      items: [{ tierName: 'Regular', quantity: 2 }],
    });
    service.forceResolveMomoPayment(first.paymentId, first.bookingId, { success: false });
    await vi.waitFor(
      async () => {
        expect((await db.bookings.get(first.bookingId))?.status).toBe('payment_failed');
      },
      { timeout: 3000, interval: 20 },
    );

    // Another buyer takes the stock in the meantime.
    const second = await service.requestMomoPayment({
      regId: regB,
      eventId: 'evt-restock',
      userId: 'u-b',
      amount: 160,
      items: [{ tierName: 'Regular', quantity: 2 }],
    });

    await expect(service.reopenMomoPayment(first.paymentId, first.bookingId)).rejects.toBeInstanceOf(
      SoldOutException,
    );
    expect((await db.bookings.get(first.bookingId))?.status).toBe('payment_failed');
    expect((await db.payments.get(first.paymentId))?.status).toBe('failed');
    expect(await db.tickets.where('bookingId').equals(first.bookingId).count()).toBe(0);

    service.forceResolveMomoPayment(second.paymentId, second.bookingId, { success: true });
    await vi.waitFor(
      async () => {
        expect((await db.bookings.get(second.bookingId))?.status).toBe('confirmed');
      },
      { timeout: 3000, interval: 20 },
    );
    expect(await db.tickets.where('eventId').equals('evt-restock').count()).toBe(2);
  }, 15_000);

  it('redeems a discount only when payment succeeds', async () => {
    await putFullEvent({
      id: 'evt-disc-paid',
      ticketTypes: [new EventTicket({ name: 'Regular', price: 80, capacity: 5 })],
    });
    const codeId = await discountService.createCode(
      new DiscountCode({ id: '', eventId: 'evt-disc-paid', code: 'TEN', percentOff: 10, capacity: 2 }),
    );
    const regId = await registrationId('evt-disc-paid', 'u-disc', 'Esi Disc');

    const request = await service.requestMomoPayment({
      regId,
      eventId: 'evt-disc-paid',
      userId: 'u-disc',
      amount: 144,
      items: [{ tierName: 'Regular', quantity: 2 }],
      discountCodeId: codeId,
    });
    expect((await db.discountCodes.get(codeId))?.used).toBe(0);
    expect((await db.payments.get(request.paymentId))?.amount).toBe(144);

    service.forceResolveMomoPayment(request.paymentId, request.bookingId, { success: false });
    await vi.waitFor(
      async () => {
        expect((await db.bookings.get(request.bookingId))?.status).toBe('payment_failed');
      },
      { timeout: 3000, interval: 20 },
    );
    expect((await db.discountCodes.get(codeId))?.used).toBe(0);
    expect(await db.tickets.count()).toBe(0);

    await service.reopenMomoPayment(request.paymentId, request.bookingId);
    service.forceResolveMomoPayment(request.paymentId, request.bookingId, { success: true });
    await vi.waitFor(
      async () => {
        expect((await db.bookings.get(request.bookingId))?.status).toBe('confirmed');
      },
      { timeout: 3000, interval: 20 },
    );
    const booking = await db.bookings.get(request.bookingId);
    expect(booking?.total).toBe(144);
    expect(booking?.discountAmount).toBe(16);
    expect(booking?.discountCodeId).toBe(codeId);
    expect((await db.discountCodes.get(codeId))?.used).toBe(1);
  }, 15_000);

  it('prevents overselling under concurrent paid multi-ticket requests', async () => {
    await putFullEvent({
      id: 'evt-race-paid',
      ticketTypes: [new EventTicket({ name: 'Regular', price: 50, capacity: 2 })],
    });
    const regA = await registrationId('evt-race-paid', 'u-race-a', 'Ama Race');
    const regB = await registrationId('evt-race-paid', 'u-race-b', 'Kofi Race');

    const results = await Promise.allSettled([
      service.requestMomoPayment({
        regId: regA,
        eventId: 'evt-race-paid',
        userId: 'u-race-a',
        amount: 100,
        items: [{ tierName: 'Regular', quantity: 2 }],
      }),
      service.requestMomoPayment({
        regId: regB,
        eventId: 'evt-race-paid',
        userId: 'u-race-b',
        amount: 100,
        items: [{ tierName: 'Regular', quantity: 2 }],
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].status === 'rejected' && rejected[0].reason).toBeInstanceOf(SoldOutException);
    expect(await db.bookings.count()).toBe(1);
    expect((await service.availability('evt-race-paid')).tiers.Regular).toBe(0);
  }, 10_000);

  it('prevents overselling under concurrent free multi-ticket confirmations', async () => {
    await putFullEvent({
      id: 'evt-race-free',
      ticketTypes: [new EventTicket({ name: 'Regular', price: 0, capacity: 3 })],
    });
    const regA = await registrationId('evt-race-free', 'u-rf-a', 'Ama Free');
    const regB = await registrationId('evt-race-free', 'u-rf-b', 'Kofi Free');
    const items = [{ tierName: 'Regular', quantity: 2 }];

    const results = await Promise.allSettled([
      service.confirmFreeBooking({ regId: regA, eventId: 'evt-race-free', userId: 'u-rf-a', items }),
      service.confirmFreeBooking({ regId: regB, eventId: 'evt-race-free', userId: 'u-rf-b', items }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(await db.tickets.where('eventId').equals('evt-race-free').count()).toBe(2);
    expect((await service.availability('evt-race-free')).tiers.Regular).toBe(1);
  }, 10_000);

  // -------------------------------------------------------------------------
  // Per-ticket verification
  // -------------------------------------------------------------------------

  it('verifies each ticket independently and never accepts a booking reference alone', async () => {
    await putFullEvent({
      id: 'evt-verify',
      ticketTypes: [
        new EventTicket({ name: 'Regular', price: 80, capacity: 4 }),
        new EventTicket({ name: 'VIP', price: 150, capacity: 2 }),
      ],
    });
    const regId = await registrationId('evt-verify', 'u-verify', 'Adjoa Verify');

    const request = await service.requestMomoPayment({
      regId,
      eventId: 'evt-verify',
      userId: 'u-verify',
      amount: 160,
      items: [
        { tierName: 'Regular', quantity: 2, attendeeNames: ['Adjoa Verify', 'Kwesi Verify'] },
      ],
    });
    service.forceResolveMomoPayment(request.paymentId, request.bookingId, { success: true });
    await vi.waitFor(
      async () => {
        expect((await db.bookings.get(request.bookingId))?.status).toBe('confirmed');
      },
      { timeout: 3000, interval: 20 },
    );
    const tickets = await service.ticketsForBooking(request.bookingId);
    expect(tickets).toHaveLength(2);
    const [first, second] = tickets;

    // A booking reference or ticket id is not a verification code.
    for (const bad of [request.bookingId, first.id, 'ref-' + request.bookingId]) {
      const err = await service.checkIn({ eventId: 'evt-verify', scannedCode: bad }).then(() => null, (e: unknown) => e);
      expect(err).toBeInstanceOf(CheckInException);
      expect((err as CheckInException).message).toBe('No booking found for this QR code.');
    }

    // Scanning ticket 1 checks in only ticket 1.
    const firstResult = await service.checkIn({ eventId: 'evt-verify', scannedCode: first.qrCode });
    expect(firstResult).toEqual({
      success: true,
      fullName: 'Adjoa Verify',
      seatNumber: first.seatNumber,
    });
    let rows = await db.tickets.where('bookingId').equals(request.bookingId).toArray();
    expect(rows.find((row) => row.id === first.id)?.checkedIn).toBe(true);
    expect(rows.find((row) => row.id === second.id)?.checkedIn).toBe(false);
    expect((await db.bookings.get(request.bookingId))?.checkedIn).toBe(false);

    // Re-scanning ticket 1 is rejected with the exact duplicate message.
    const again = await service
      .checkIn({ eventId: 'evt-verify', scannedCode: first.qrCode })
      .then(() => null, (e: unknown) => e);
    expect(again).toBeInstanceOf(CheckInException);
    expect((again as CheckInException).code).toBe('already_checked_in');
    expect((again as CheckInException).message).toBe('This ticket has already been scanned.');

    // Ticket 1's QR does not work for a different event.
    await putFullEvent({
      id: 'evt-verify-other',
      ticketTypes: [new EventTicket({ name: 'Regular', price: 80, capacity: 4 })],
    });
    const wrongEvent = await service
      .checkIn({ eventId: 'evt-verify-other', scannedCode: second.qrCode })
      .then(() => null, (e: unknown) => e);
    expect(wrongEvent).toBeInstanceOf(CheckInException);
    expect((wrongEvent as CheckInException).message).toBe('No booking found for this QR code.');

    // Ticket 2 verifies independently; only after all tickets are scanned is the booking marked checked in.
    const secondResult = await service.checkIn({ eventId: 'evt-verify', scannedCode: second.qrCode });
    expect(secondResult.fullName).toBe('Kwesi Verify');
    expect(secondResult.seatNumber).toBe(second.seatNumber);
    rows = await db.tickets.where('bookingId').equals(request.bookingId).toArray();
    expect(rows.every((row) => row.checkedIn === true)).toBe(true);
    const finalBooking = await db.bookings.get(request.bookingId);
    expect(finalBooking?.checkedIn).toBe(true);
    expect(typeof finalBooking?.checkedInAt).toBe('string');
  }, 15_000);

  it('checkInBySeat checks in the matching individual ticket', async () => {
    await putFullEvent({
      id: 'evt-seat',
      ticketTypes: [new EventTicket({ name: 'Regular', price: 0, capacity: 5 })],
    });
    const regId = await registrationId('evt-seat', 'u-seat', 'Seat Holder');
    const booking = await service.confirmFreeBooking({
      regId,
      eventId: 'evt-seat',
      userId: 'u-seat',
      items: [{ tierName: 'Regular', quantity: 3, attendeeNames: ['One', 'Two', 'Three'] }],
    });
    const tickets = await service.ticketsForBooking(booking.id);
    const target = tickets[1];

    const result = await service.checkInBySeat({ eventId: 'evt-seat', seatNumber: target.seatNumber });
    expect(result).toEqual({ success: true, fullName: 'Two', seatNumber: target.seatNumber });
    const after = await service.ticketsForBooking(booking.id);
    expect(after.map((ticket) => ticket.checkedIn)).toEqual([false, true, false]);

    const missing = await service
      .checkInBySeat({ eventId: 'evt-seat', seatNumber: 'S-999' })
      .then(() => null, (e: unknown) => e);
    expect(missing).toBeInstanceOf(CheckInException);
    expect((missing as CheckInException).message).toBe('No booking found for seat S-999.');
  });

  // -------------------------------------------------------------------------
  // Cancellation
  // -------------------------------------------------------------------------

  it('cancelling voids every ticket, frees capacity, and blocks verification', async () => {
    await putFullEvent({
      id: 'evt-cancel-multi',
      ticketTypes: [
        new EventTicket({ name: 'Regular', price: 0, capacity: 2 }),
        new EventTicket({ name: 'VIP', price: 0, capacity: 2 }),
      ],
    });
    const regId = await registrationId('evt-cancel-multi', 'u-cancel', 'Cancel Me');
    const booking = await service.confirmFreeBooking({
      regId,
      eventId: 'evt-cancel-multi',
      userId: 'u-cancel',
      items: [
        { tierName: 'Regular', quantity: 2 },
        { tierName: 'VIP', quantity: 1 },
      ],
    });
    const tickets = await service.ticketsForBooking(booking.id);
    expect(tickets).toHaveLength(3);
    expect((await service.availability('evt-cancel-multi')).tiers).toEqual({ Regular: 0, VIP: 1 });

    await service.cancelBooking(booking.id, { byOrganizer: false });

    const stored = await db.bookings.get(booking.id);
    expect(stored?.status).toBe('cancelled');
    const after = await service.ticketsForBooking(booking.id);
    expect(after.map((ticket) => ticket.status)).toEqual(['void', 'void', 'void']);
    expect((await service.availability('evt-cancel-multi')).tiers).toEqual({ Regular: 2, VIP: 2 });

    const scan = await service
      .checkIn({ eventId: 'evt-cancel-multi', scannedCode: tickets[0].qrCode })
      .then(() => null, (e: unknown) => e);
    expect(scan).toBeInstanceOf(CheckInException);
    expect((scan as CheckInException).message).toBe('This booking is not confirmed (cancelled).');

    // Freed stock can be sold again.
    const newReg = await registrationId('evt-cancel-multi', 'u-new', 'New Buyer');
    const newBooking = await service.confirmFreeBooking({
      regId: newReg,
      eventId: 'evt-cancel-multi',
      userId: 'u-new',
      items: [{ tierName: 'Regular', quantity: 2 }],
    });
    const newTickets = await service.ticketsForBooking(newBooking.id);
    expect(newTickets).toHaveLength(2);
    expect(newTickets.every((ticket) => ticket.qrCode !== tickets[0].qrCode)).toBe(true);
  });

  // -------------------------------------------------------------------------
  // Legacy compatibility
  // -------------------------------------------------------------------------

  it('keeps legacy single-ticket bookings working alongside issued tickets', async () => {
    await putEvent({
      id: 'evt-legacy',
      ticketTypes: [new EventTicket({ name: 'Regular', price: 0, capacity: 5 })],
    });
    await putRegistration({
      id: 'reg-legacy',
      eventId: 'evt-legacy',
      userId: 'u-legacy',
      fullName: 'Legacy Holder',
      ticketType: 'Regular',
    });
    await putBooking({
      id: 'bkg-legacy',
      regId: 'reg-legacy',
      eventId: 'evt-legacy',
      userId: 'u-legacy',
      qrCode: 'QR-LEGACY-1',
      seatNumber: 'S-9',
    });

    // No ticket rows exist for legacy bookings; one is synthesized with the legacy QR.
    expect(await db.tickets.count()).toBe(0);
    const tickets = await service.ticketsForBooking('bkg-legacy');
    expect(tickets).toHaveLength(1);
    expect(tickets[0]).toMatchObject({
      id: 'tkt-legacy-bkg-legacy',
      qrCode: 'QR-LEGACY-1',
      bookingId: 'bkg-legacy',
      eventId: 'evt-legacy',
      ticketType: 'Regular',
      holderName: 'Legacy Holder',
      seatNumber: 'S-9',
      ticketNumber: 1,
      checkedIn: false,
    });
    expect(await service.ticketsForEvent('evt-legacy')).toHaveLength(1);

    // Legacy verify flow still checks in via the original QR and exact errors.
    const checked = await service.checkIn({ eventId: 'evt-legacy', scannedCode: 'QR-LEGACY-1' });
    expect(checked).toEqual({ success: true, fullName: 'Legacy Holder', seatNumber: 'S-9' });
    expect((await db.bookings.get('bkg-legacy'))?.checkedIn).toBe(true);
    const again = await service
      .checkIn({ eventId: 'evt-legacy', scannedCode: 'QR-LEGACY-1' })
      .then(() => null, (e: unknown) => e);
    expect((again as Error).message).toBe('This ticket has already been scanned.');

    // Legacy bookings are still listed for their user and mixed with multi-ticket ones.
    const listed = await firstValue(service.bookingsForUser('u-legacy'));
    expect(listed.map((booking) => booking.id)).toEqual(['bkg-legacy']);
  });

  it('legacy single-ticket bookings can still be created through the fallback path', async () => {
    await putEvent({
      id: 'evt-legacy-free',
      ticketTypes: [new EventTicket({ name: 'Regular', price: 0, capacity: 3 })],
    });
    const regId = await putRegistration({ id: 'reg-lf', eventId: 'evt-legacy-free', userId: 'u-lf', fullName: 'Old Flow' });
    const booking = await service.confirmFreeBooking({
      regId,
      eventId: 'evt-legacy-free',
      userId: 'u-lf',
    });
    expect(booking.status).toBe('confirmed');
    expect(booking.quantity).toBe(1);
    expect(booking.items).toHaveLength(1);
    expect(booking.items[0]).toMatchObject({ tierName: 'Regular', quantity: 1, unitPrice: 0 });
    const tickets = await service.ticketsForBooking(booking.id);
    expect(tickets).toHaveLength(1);
    expect(tickets[0].holderName).toBe('Old Flow');
    expect(await service.availability('evt-legacy-free')).toEqual({
      tiers: { Regular: 2 },
      maxTicketsPerBooking: 0,
    });
  });

  it('reports payment exceptions as MomoPaymentException with legacy-compatible messages', async () => {
    await putEvent({
      id: 'evt-zero',
      ticketTypes: [new EventTicket({ name: 'Regular', price: 0, capacity: 3 })],
    });
    await expect(
      service.requestMomoPayment({ regId: 'reg', eventId: 'evt-zero', userId: 'u', amount: 0 }),
    ).rejects.toBeInstanceOf(MomoPaymentException);
  });
});
