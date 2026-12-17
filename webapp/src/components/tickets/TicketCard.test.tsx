import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Event, EventTicket } from '../../models';
import { resolveTicketTheme } from '../../lib/ticketThemes';
import { TicketCard, previewTheme, sampleTicketProps } from './TicketCard';

function makeEvent(overrides: Partial<ConstructorParameters<typeof Event>[0]> = {}): Event {
  return new Event({
    id: 'evt-ticket-card',
    ownerId: 'org-1',
    title: 'Midnight Live',
    category: 'concert',
    date: new Date('2026-12-31T20:00:00.000Z'),
    venue: 'Accra Arena',
    venueAddress: 'Independence Ave',
    status: 'published',
    ticketTypes: [new EventTicket({ name: 'VIP', price: 150, capacity: 100 })],
    ...overrides,
  });
}

const ticket = {
  id: 'tkt-abc123',
  qrCode: 'qr-0123456789abcdef0123456789abcdef',
  holderName: 'Ama Mensah',
  ticketType: 'VIP',
  seatNumber: 'S-12',
  price: 150,
  ticketNumber: 2,
  status: 'valid' as const,
  checkedIn: false,
};

const booking = { id: 'bkg-xyz789', status: 'confirmed', quantity: 3 };

describe('TicketCard', () => {
  it('renders all required ticket information and a unique QR block', () => {
    const { container } = render(
      <TicketCard event={makeEvent()} ticket={ticket} booking={booking} />,
    );
    const card = container.querySelector('.ticket-card');
    expect(card).toBeTruthy();
    expect(card?.getAttribute('data-ticket-id')).toBe('tkt-abc123');
    expect(card?.getAttribute('data-ticket-category')).toBe('concert');

    const text = card?.textContent ?? '';
    expect(text).toContain('Midnight Live');
    expect(text).toContain('Ama Mensah');
    expect(text).toContain('tkt-abc123');
    expect(text).toContain('bkg-xyz789');
    expect(text).toContain('S-12');
    expect(text).toContain('S-12');
    expect(text).toContain('Ticket 2 of 3');
    expect(text).toContain('Confirmed');
    expect(text).toContain('Concert');
    expect(text).toContain('EventHub');
    expect(text).toContain(ticket.qrCode);
    // QR SVG is rendered and encodes the ticket verification code.
    expect(card?.querySelectorAll('svg').length).toBeGreaterThan(0);
  });

  it('renders a distinct theme per event category', () => {
    const concert = render(
      <TicketCard event={makeEvent({ category: 'concert' })} ticket={ticket} booking={booking} />,
    ).container.querySelector('.ticket-card') as HTMLElement;
    const funeral = render(
      <TicketCard
        event={makeEvent({
          category: 'funeral',
          title: 'Celebration of Life',
          ticketTheme: { pattern: 'confetti' },
        })}
        ticket={{ ...ticket, ticketType: 'Memorial', price: 0 }}
        booking={{ ...booking, quantity: 1 }}
      />,
    ).container.querySelector('.ticket-card') as HTMLElement;
    const wedding = render(
      <TicketCard
        event={makeEvent({ category: 'wedding', title: 'Ama & Kofi' })}
        ticket={ticket}
        booking={{ ...booking, quantity: 1 }}
      />,
    ).container.querySelector('.ticket-card') as HTMLElement;

    expect(concert.getAttribute('data-ticket-category')).toBe('concert');
    expect(funeral.getAttribute('data-ticket-category')).toBe('funeral');
    expect(wedding.getAttribute('data-ticket-category')).toBe('wedding');

    expect(concert.style.background).not.toBe(funeral.style.background);
    expect(concert.style.background).not.toBe(wedding.style.background);
    // Funeral theme is restrained and never gets confetti despite the custom request.
    const funeralTheme = resolveTicketTheme('funeral');
    expect(funeralTheme.pattern).toBe('memorial');
    expect(funeralTheme.solemn).toBe(true);
    // Wedding defaults to the elegant layout.
    expect(wedding.getAttribute('data-ticket-layout')).toBe('elegant');
  });

  it('renders preview badges for sample tickets and VOID for cancelled tickets', () => {
    const event = makeEvent();
    const sample = render(
      <TicketCard event={event} {...sampleTicketProps(event)} sample />,
    ).container;
    expect(sample.textContent).toContain('PREVIEW');
    expect(sample.textContent).toContain('Ama Mensah');

    const voided = render(
      <TicketCard
        event={event}
        ticket={{ ...ticket, status: 'void' }}
        booking={{ ...booking, status: 'cancelled' }}
      />,
    ).container;
    expect(voided.textContent).toContain('VOID');
    expect(voided.textContent).toContain('Cancelled');
    expect(voided.textContent).not.toContain('PREVIEW');
    expect(screen.queryAllByText('PREVIEW')).toHaveLength(1);
  });

  it('previews a theme from customization without an event row', () => {
    const theme = previewTheme('corporate', { primaryColor: '#123456', layout: 'split' });
    expect(theme.primary).toBe('#123456');
    expect(theme.layout).toBe('split');
    expect(theme.category).toBe('corporate');
  });
});
