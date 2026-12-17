import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Calendar1,
  DocumentDownload,
  Location,
  Printer,
  Ticket as TicketIcon,
} from 'iconsax-react';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusTag,
} from '../../components/ui';
import { TicketCard } from '../../components/tickets/TicketCard';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { useLive } from '../../db/live';
import { EventService, RefundService, RegistrationService } from '../../services';
import { Event, Ticket, type Booking, type Payment } from '../../models';
import { formatCurrency, formatTicketDate } from '../../lib/format';
import { downloadTicketsPdf, ticketPdfFilename } from '../../lib/ticketPdf';

export default function BookingScreen() {
  const { bookingId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const requestedTicketId = searchParams.get('ticket') ?? '';
  const { uid } = useAuth();
  const { success, error: showError } = useToast();

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState(requestedTicketId);
  const [printTargetId, setPrintTargetId] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState<'selected' | 'all' | null>(null);
  const ticketRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const eventServiceLocal = useMemo(() => new EventService(), []);
  const registrationService = useMemo(() => new RegistrationService(), []);
  const refundService = useMemo(() => new RefundService(), []);

  const { data: bookings, loading, error } = useLive(
    () => registrationService.bookingsForUser(uid ?? ''),
    [uid, bookingId],
  );
  const booking: Booking | undefined = (bookings ?? []).find((row) => row.id === bookingId);

  const { data: event } = useLive<Event | null>(
    () => eventServiceLocal.getEvent(booking?.eventId ?? ''),
    [booking?.eventId ?? ''],
  );

  const payment = useLive(() => refundService.paymentForBooking(bookingId), [bookingId]).data;

  const { data: ticketRows } = useLive<Ticket[]>(
    () => registrationService.ticketsForBooking(bookingId),
    [bookingId, booking?.status],
  );
  const tickets = useMemo(() => ticketRows ?? [], [ticketRows]);

  // Keep the selected ticket valid as tickets load or change.
  useEffect(() => {
    if (tickets.length === 0) return;
    setSelectedId((current) => {
      if (current && tickets.some((ticket) => ticket.id === current)) return current;
      if (requestedTicketId && tickets.some((ticket) => ticket.id === requestedTicketId)) {
        return requestedTicketId;
      }
      return tickets[0].id;
    });
  }, [tickets, requestedTicketId]);

  const selectedTicket = tickets.find((ticket) => ticket.id === selectedId) ?? tickets[0];

  function selectTicket(ticketId: string) {
    setSelectedId(ticketId);
    const el = document.getElementById(`ticket-item-${ticketId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function printTickets(targetTicketId: string | null) {
    setPrintTargetId(targetTicketId);
    // Let React commit the print-scope class before opening the dialog.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => window.print());
    });
  }

  async function downloadPdf(mode: 'selected' | 'all') {
    if (!booking) return;
    const chosen =
      mode === 'all'
        ? tickets
        : selectedTicket
          ? [selectedTicket]
          : [];
    const elements = chosen
      .map((ticket) => ticketRefs.current[ticket.id])
      .filter((el): el is HTMLDivElement => el != null);
    if (elements.length === 0) {
      showError('No tickets available to download yet.');
      return;
    }
    setPdfBusy(mode);
    try {
      const filename = ticketPdfFilename(
        event?.title,
        mode === 'all' ? `${booking.id}-all` : booking.id,
      );
      await downloadTicketsPdf(elements, filename);
      success(mode === 'all' ? 'All tickets downloaded as PDF.' : 'Ticket downloaded as PDF.');
    } catch (err) {
      showError(`Could not create PDF: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setPdfBusy(null);
    }
  }

  async function requestRefund() {
    if (!booking) return;
    setBusy(true);
    try {
      await registrationService.cancelBooking(bookingId, { byOrganizer: false });
      const paid: Payment | null = payment ?? (await refundService.paymentForBooking(bookingId));
      if (paid && paid.amount > 0) {
        await refundService.requestRefund(booking, paid);
        success('Booking cancelled. Refund request submitted.');
      } else {
        success('Booking cancelled.');
      }
      setConfirmOpen(false);
    } catch (err) {
      showError(`Could not cancel: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading ticket">
        <Skeleton className="h-80 w-full" radius="rounded-lg" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Something went wrong." body="Could not load bookings." />;
  }

  if (!booking) {
    return <EmptyState title="Booking not found." />;
  }

  const breakdown = booking.items.length > 0
    ? booking.items
    : tickets.length > 0 && tickets[0]
      ? [
          {
            tierName: tickets[0].ticketType || 'General',
            quantity: tickets.length,
            unitPrice: tickets[0].price,
            subtotal: tickets.reduce((sum, ticket) => sum + ticket.price, 0),
          },
        ]
      : [];
  const subtotal =
    booking.subtotal > 0
      ? booking.subtotal
      : breakdown.reduce((sum, item) => sum + item.subtotal, 0);
  const total = booking.total > 0 ? booking.total : subtotal;
  const ticketCount = tickets.length || booking.quantity || 1;

  return (
    <div className="animate-fadeup pb-4">
      <div className="no-print">
        <div className="rounded-[20px] border border-border bg-surface p-5 shadow-card">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-primary">
                {ticketCount > 1 ? `${ticketCount} admission tickets` : 'Admission ticket'}
              </p>
              <h1 className="mt-1 text-title font-extrabold text-textprimary">
                {event?.title ?? 'Booking'}
              </h1>
              {event && (
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-textmuted">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar1 size={14} className="shrink-0" />
                    {formatTicketDate(event.date)}
                  </span>
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <Location size={14} className="shrink-0" />
                    <span className="truncate">{event.venue}</span>
                  </span>
                </p>
              )}
            </div>
            <div className="flex flex-col items-start gap-2 tablet:items-end">
              <StatusTag status={booking.status} />
              <span className="inline-flex items-center gap-1.5 text-caption text-textmuted">
                <TicketIcon size={14} className="shrink-0" />
                <span>
                  Booking ref: <span className="font-semibold text-textprimary">{booking.id}</span>
                </span>
              </span>
            </div>
          </div>

          {breakdown.length > 0 && (
            <div className="mt-4 rounded-base border border-border bg-neutralbg/30 px-4 py-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-textmuted">
                Order summary
              </p>
              <ul className="mt-2 space-y-1.5">
                {breakdown.map((item) => (
                  <li
                    key={item.tierName}
                    className="flex items-baseline justify-between gap-3 text-body"
                  >
                    <span className="min-w-0 truncate text-textprimary">
                      <span className="font-bold">{item.quantity} ×</span> {item.tierName}
                      <span className="text-caption text-textmuted">
                        {' '}
                        @ {formatCurrency(item.unitPrice)}
                      </span>
                    </span>
                    <span className="shrink-0 font-semibold text-textprimary">
                      {formatCurrency(item.subtotal)}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 space-y-1 border-t border-border pt-2">
                <div className="flex items-baseline justify-between gap-3 text-body text-textmuted">
                  <span>Subtotal</span>
                  <span>{formatCurrency(subtotal)}</span>
                </div>
                {booking.discountAmount > 0 && (
                  <div className="flex items-baseline justify-between gap-3 text-body text-success">
                    <span>Discount</span>
                    <span>- {formatCurrency(booking.discountAmount)}</span>
                  </div>
                )}
                <div className="flex items-baseline justify-between gap-3 text-subtitle font-extrabold text-textprimary">
                  <span>Total</span>
                  <span>{total > 0 ? formatCurrency(total) : 'Free'}</span>
                </div>
              </div>
            </div>
          )}

          {tickets.length > 1 && (
            <div className="mt-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-textmuted">
                Choose a ticket to view or print
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {tickets.map((ticket) => {
                  const active = selectedTicket?.id === ticket.id;
                  return (
                    <button
                      key={ticket.id}
                      type="button"
                      onClick={() => selectTicket(ticket.id)}
                      aria-pressed={active}
                      className={`rounded-pill border px-3 py-1.5 text-caption font-semibold transition-colors duration-150 ${
                        active
                          ? 'border-primary bg-primary text-white'
                          : 'border-border bg-surface text-textprimary hover:border-primary'
                      }`}
                    >
                      Ticket {ticket.ticketNumber} · {ticket.holderName || 'Attendee'}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {tickets.length > 0 && (
          <div className="mt-4 grid gap-3 tablet:grid-cols-2">
            {tickets.length > 1 ? (
              <>
                <Button
                  fullWidth
                  size="lg"
                  icon={<Printer size={18} />}
                  onClick={() => printTickets(selectedTicket?.id ?? null)}
                >
                  Print selected ticket
                </Button>
                <Button
                  fullWidth
                  size="lg"
                  variant="secondary"
                  icon={<Printer size={18} />}
                  onClick={() => printTickets(null)}
                >
                  {`Print all tickets (${tickets.length})`}
                </Button>
                <Button
                  fullWidth
                  variant="secondary"
                  loading={pdfBusy === 'selected'}
                  disabled={pdfBusy != null}
                  icon={<DocumentDownload size={18} />}
                  onClick={() => void downloadPdf('selected')}
                >
                  Download selected PDF
                </Button>
                <Button
                  fullWidth
                  variant="secondary"
                  loading={pdfBusy === 'all'}
                  disabled={pdfBusy != null}
                  icon={<DocumentDownload size={18} />}
                  onClick={() => void downloadPdf('all')}
                >
                  {`Download all (${tickets.length}) PDF`}
                </Button>
              </>
            ) : (
              <>
                <Button
                  fullWidth
                  size="lg"
                  icon={<Printer size={18} />}
                  onClick={() => printTickets(selectedTicket?.id ?? null)}
                >
                  Print ticket
                </Button>
                <Button
                  fullWidth
                  size="lg"
                  variant="secondary"
                  loading={pdfBusy === 'selected'}
                  disabled={pdfBusy != null}
                  icon={<DocumentDownload size={18} />}
                  onClick={() => void downloadPdf('selected')}
                >
                  Download PDF
                </Button>
              </>
            )}
          </div>
        )}

        {tickets.length === 0 && (
          <div className="mt-4 rounded-lg border border-border bg-surface p-6 text-center shadow-card">
            {booking.status === 'cancelled' ? (
              <p className="text-body text-textmuted">
                This booking was cancelled. No admission tickets are valid.
              </p>
            ) : booking.status === 'pending' || booking.status === 'payment_failed' ? (
              <>
                <p className="text-body font-semibold text-textprimary">
                  {booking.status === 'payment_failed'
                    ? 'Your payment did not go through.'
                    : 'Your payment is still pending.'}
                </p>
                <p className="mt-1 text-caption text-textmuted">
                  Tickets are issued only after payment succeeds.
                </p>
                {event && (
                  <Link
                    to={`/event/${event.id}/pay/${booking.id}`}
                    className="mt-4 inline-flex items-center justify-center rounded-md bg-primary px-5 py-2.5 text-button font-bold text-white transition-colors duration-200 hover:bg-primarystrong"
                  >
                    {booking.status === 'payment_failed' ? 'Retry payment' : 'Complete payment'}
                  </Link>
                )}
              </>
            ) : (
              <p className="text-body text-textmuted">
                Tickets for this booking are not available yet.
              </p>
            )}
          </div>
        )}

        <div className="mt-4 space-y-3">
          {event && (
            <Button
              fullWidth
              variant="secondary"
              onClick={() => setConfirmOpen(true)}
              disabled={booking.status === 'cancelled'}
            >
              Cancel / request refund
            </Button>
          )}

          {event?.thankYouMessage && (
            <p className="rounded-lg border border-border bg-surface p-4 text-body text-textmuted">
              {event.thankYouMessage}
            </p>
          )}

          {event && (
            <Link
              to={`/event/${event.id}/rate`}
              className="flex items-center justify-center rounded-lg border border-border bg-surface px-4 py-3.5 text-button text-primary transition-colors duration-200 hover:border-primary"
            >
              {`How was ${event.title}? Rate the organizer`}
            </Link>
          )}

          <div className="flex justify-center pt-1">
            <Link
              to="/bookings"
              className="text-button text-textmuted transition-colors duration-200 hover:text-primary"
            >
              My Bookings
            </Link>
          </div>
        </div>
      </div>

      {tickets.length > 0 && event && (
        <div
          className="ticket-batch mt-2 space-y-5"
          data-scope={printTargetId ? 'selected' : 'all'}
          data-booking-id={booking.id}
        >
          {tickets.map((ticket) => {
            const isSelected = selectedTicket?.id === ticket.id;
            return (
              <div
                key={ticket.id}
                id={`ticket-item-${ticket.id}`}
                data-ticket-id={ticket.id}
                className={`ticket-print-item scroll-mt-20 ${
                  printTargetId === ticket.id ? 'is-print-target' : ''
                }`}
              >
                {tickets.length > 1 && (
                  <div className="no-print mb-2 flex items-center justify-between gap-3 px-1">
                    <p className="text-caption font-bold text-textprimary">
                      Ticket {ticket.ticketNumber} of {tickets.length}
                      <span className="ml-2 font-normal text-textmuted">
                        {ticket.holderName} · {ticket.ticketType || 'General'}
                      </span>
                    </p>
                    <span className="text-caption text-textmuted">
                      {ticket.seatNumber ? `Seat ${ticket.seatNumber}` : ''}
                    </span>
                  </div>
                )}
                <div
                  ref={(el) => {
                    ticketRefs.current[ticket.id] = el;
                  }}
                  className={`rounded-[22px] transition-shadow duration-200 ${
                    isSelected && tickets.length > 1
                      ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                      : ''
                  }`}
                >
                  <TicketCard
                    event={event}
                    ticket={{
                      id: ticket.id,
                      qrCode: ticket.qrCode,
                      holderName: ticket.holderName,
                      ticketType: ticket.ticketType,
                      seatNumber: ticket.seatNumber,
                      price: ticket.price,
                      ticketNumber: ticket.ticketNumber,
                      status: ticket.status,
                      checkedIn: ticket.checkedIn,
                    }}
                    booking={{
                      id: booking.id,
                      status: booking.status,
                      quantity: booking.quantity || tickets.length,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Cancel booking?"
        body={`Are you sure you want to cancel your booking for ${event?.title ?? 'this event'}? This cannot be undone.`}
        confirmLabel="Cancel booking"
        cancelLabel="Keep booking"
        danger
        loading={busy}
        onConfirm={() => void requestRefund()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
