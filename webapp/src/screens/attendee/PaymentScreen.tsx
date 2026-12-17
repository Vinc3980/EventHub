import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Information, Wallet1 } from 'iconsax-react';
import { Button, Field, Input, Select, Sheet, Skeleton, ErrorState } from '../../components/ui';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { useLive } from '../../db/live';
import { db } from '../../db/db';
import {
  BookingLimitException,
  EventService,
  RefundService,
  RegistrationService,
  SoldOutException,
} from '../../services';
import { Event, type Booking } from '../../models';
import { MOMO_NETWORKS, platformFee } from '../../lib/constants';
import { formatCurrency } from '../../lib/format';

type Phase = 'form' | 'pending' | 'failed';

interface PaymentState {
  originalAmount?: number;
  discountCodeId?: string;
}

export default function PaymentScreen() {
  const { eventId = '', bookingId = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { uid, user } = useAuth();
  const { error: showError } = useToast();

  const navState = (location.state ?? null) as PaymentState | null;

  const [phase, setPhase] = useState<Phase>('form');
  const [momoNumber, setMomoNumber] = useState(user?.savedMomoNumber ?? '');
  const [momoNetwork, setMomoNetwork] = useState(
    (MOMO_NETWORKS as readonly string[]).includes(user?.savedMomoNetwork ?? '')
      ? (user?.savedMomoNetwork ?? MOMO_NETWORKS[0])
      : MOMO_NETWORKS[0],
  );
  const [paying, setPaying] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [soldOutOpen, setSoldOutOpen] = useState(false);
  const [soldOutMessage, setSoldOutMessage] = useState(
    'This ticket type just sold out. Pick another.',
  );
  const initialized = useRef(false);

  const registrationService = useMemo(() => new RegistrationService(), []);
  const eventService = useMemo(() => new EventService(), []);
  const refundService = useMemo(() => new RefundService(), []);

  const { data: bookings, error: bookingsError } = useLive(
    () => registrationService.bookingsForUser(uid ?? ''),
    [uid, bookingId],
  );
  const booking = useMemo(
    () => (bookings ?? []).find((row) => row.id === bookingId) as Booking | undefined,
    [bookings, bookingId],
  );

  const payment = useLive(() => refundService.paymentForBooking(bookingId), [bookingId]).data;

  const { data: event } = useLive<Event | null>(
    () => eventService.getEvent(eventId),
    [eventId],
  );

  // Legacy compatibility: older bookings have no items, so we fall back to
  // the registration's chosen tier name for the sold-out pre-check.
  const tierName =
    useLive<string>(
      async () => {
        if (!booking || booking.items.length > 0) return '';
        const reg = await db.registrations.get(booking.regId);
        return String(reg?.ticketType ?? '');
      },
      [booking?.regId ?? '', booking?.items.length ?? 0],
    ).data ?? '';

  const total =
    payment?.amount ??
    ((booking && booking.total > 0 ? booking.total : 0) ||
      navState?.originalAmount ||
      0);
  const storedSubtotal = booking && booking.subtotal > 0 ? booking.subtotal : 0;
  const subtotal =
    storedSubtotal > 0
      ? storedSubtotal
      : booking && booking.total > 0 && booking.discountAmount > 0
        ? booking.total + booking.discountAmount
        : navState?.originalAmount ?? total;
  const discountAmount =
    booking && booking.discountAmount > 0
      ? booking.discountAmount
      : Math.max(0, subtotal - total);
  const fee = platformFee(total);
  const amountLabel = formatCurrency(total);
  const canPay = momoNumber.trim().length > 0 && payment != null;

  const itemRows =
    booking && booking.items.length > 0
      ? booking.items.map((item) => ({
          key: item.tierName,
          label: `${item.quantity} × ${item.tierName}`,
          detail: `${formatCurrency(item.unitPrice)} each`,
          subtotal: item.subtotal,
        }))
      : [
          {
            key: 'legacy',
            label: tierName ? `1 × ${tierName}` : 'Ticket',
            detail: '',
            subtotal,
          },
        ];

  useEffect(() => {
    if (!booking) return;
    if (booking.status === 'confirmed') {
      navigate(`/booking/${bookingId}`, { replace: true });
      return;
    }
    if (booking.status === 'payment_failed' && phase === 'pending') {
      setPhase('failed');
    }
    if (!initialized.current) {
      initialized.current = true;
      if (booking.status === 'payment_failed') setPhase('failed');
    }
  }, [booking?.status, phase, bookingId, navigate, booking]);

  function handlePaymentError(err: unknown) {
    if (err instanceof SoldOutException) {
      setSoldOutMessage(err.message || 'This ticket type just sold out. Pick another.');
      setSoldOutOpen(true);
    } else if (err instanceof BookingLimitException) {
      showError(err.message);
    } else {
      showError(
        err instanceof Error && err.message.length > 0
          ? err.message
          : 'Payment request failed. Please try again.',
      );
    }
  }

  async function pay() {
    if (!payment || !booking || paying) return;
    setPaying(true);
    try {
      // Failed or non-pending attempts are re-validated (stock, price,
      // discount) and moved back to pending before retrying the gateway.
      if (booking.status === 'payment_failed' || payment.status !== 'pending') {
        await registrationService.reopenMomoPayment(payment.id, bookingId);
      }

      if (booking.items.length > 0) {
        const quote = await registrationService.quoteBooking({
          eventId,
          items: booking.items.map((item) => ({
            tierName: item.tierName,
            quantity: item.quantity,
            attendeeNames: item.attendeeNames,
          })),
          discountCodeId: booking.discountCodeId,
          excludeBookingId: bookingId,
        });
        if (quote.total <= 0) {
          showError('This booking no longer requires payment. Return to the event to continue.');
          return;
        }
      } else if (tierName.length > 0) {
        const remaining = await eventService.remainingCapacity(eventId, tierName);
        if (remaining === 0) {
          setSoldOutMessage('This ticket type just sold out. Pick another.');
          setSoldOutOpen(true);
          return;
        }
      }

      // SIMULATED: the MoMo gateway call resolves locally, no network request.
      registrationService.resolveMomoPaymentSimulated(payment.id, bookingId);
      setPhase('pending');
    } catch (err) {
      handlePaymentError(err);
    } finally {
      setPaying(false);
    }
  }

  async function retry() {
    if (!payment || !booking) return;
    setRetrying(true);
    try {
      await registrationService.reopenMomoPayment(payment.id, bookingId);
      setPhase('form');
    } catch (err) {
      handlePaymentError(err);
    } finally {
      setRetrying(false);
    }
  }

  function cancel() {
    navigate(`/event/${eventId}`, { replace: true });
  }

  if (bookingsError) {
    return <ErrorState title="Something went wrong." body="Payment request failed. Please try again." />;
  }

  if (!booking || !payment) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading payment">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  if (phase === 'pending') {
    return (
      <div className="animate-fadeup flex flex-col items-center rounded-lg border border-border bg-surface px-6 py-10 text-center shadow-card">
        <span className="flex h-16 w-16 items-center justify-center rounded-base bg-neutralbg">
          <span
            className="h-8 w-8 animate-spin rounded-full border-[3px] border-current border-t-transparent text-primary"
            aria-hidden="true"
          />
        </span>
        <h1 className="mt-5 text-title text-textprimary">Waiting for MoMo approval</h1>
        <p className="mt-2 text-body text-textmuted">
          Check your phone and approve the payment of {amountLabel}.
        </p>
        <p className="mt-1 text-caption text-textmuted">
          This can take a few seconds. Do not close this screen.
        </p>
        <div className="mt-6 w-full max-w-[320px]">
          <Button variant="secondary" fullWidth onClick={cancel}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  if (phase === 'failed') {
    return (
      <div className="animate-fadeup flex flex-col items-center rounded-lg border border-border bg-surface px-6 py-10 text-center shadow-card">
        <span className="flex h-16 w-16 items-center justify-center rounded-base bg-dangerbg">
          <Information size={30} className="text-danger" />
        </span>
        <h1 className="mt-5 text-title text-textprimary">Payment failed</h1>
        <p className="mt-2 text-body text-textmuted">Payment was declined. Please try again.</p>
        <p className="mt-1 text-caption text-textmuted">
          No tickets have been issued for this attempt.
        </p>
        <div className="mt-6 flex w-full max-w-[320px] flex-col gap-3">
          <Button fullWidth loading={retrying} onClick={() => void retry()}>
            Retry
          </Button>
          <Button variant="secondary" fullWidth onClick={cancel}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fadeup pb-4">
      <section className="rounded-lg border border-border bg-surface p-4 shadow-card">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-10 text-primary">
            <Wallet1 size={20} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-subtitle text-textprimary">
              {event?.title ?? 'Payment'}
            </p>
            <p className="truncate text-caption text-textmuted">
              {event?.venue}
              <span className="mx-1.5">·</span>
              Ref {booking.id}
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-2 border-t border-border pt-4">
          <ul className="space-y-2">
            {itemRows.map((row) => (
              <li key={row.key} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0">
                  <span className="block truncate text-body font-semibold text-textprimary">
                    {row.label}
                  </span>
                  {row.detail && (
                    <span className="block text-caption text-textmuted">{row.detail}</span>
                  )}
                </span>
                <span className="shrink-0 text-body font-semibold text-textprimary">
                  {formatCurrency(row.subtotal)}
                </span>
              </li>
            ))}
          </ul>

          <div className="space-y-2 border-t border-border pt-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-body text-textmuted">Ticket subtotal</span>
              <span className="shrink-0 text-body font-semibold text-textprimary">
                {formatCurrency(subtotal)}
              </span>
            </div>
            {discountAmount > 0 && (
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-body text-textmuted">Discount</span>
                <span className="shrink-0 text-body font-semibold text-success">
                  - {formatCurrency(discountAmount)}
                </span>
              </div>
            )}
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-body text-textmuted">
                Platform fee (2%, included)
              </span>
              <span className="shrink-0 text-body font-semibold text-textprimary">
                {formatCurrency(fee)}
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-border pt-3">
              <span className="min-w-0 truncate text-subtitle font-extrabold text-textprimary">
                Total
              </span>
              <span className="shrink-0 text-subtitle font-extrabold text-textprimary">
                {formatCurrency(total)}
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-4 rounded-lg border border-border bg-surface p-4">
        <h2 className="text-subtitle text-textprimary">MoMo number</h2>
        <div className="mt-3 space-y-3">
          <Field label="MoMo number" required>
            <Input
              inputMode="numeric"
              autoComplete="tel"
              placeholder="024 000 0000"
              leading={<Wallet1 size={18} />}
              value={momoNumber}
              onChange={(e) => setMomoNumber(e.target.value)}
            />
          </Field>
          <Field label="Network" required>
            <Select value={momoNetwork} onChange={(e) => setMomoNetwork(e.target.value)}>
              {MOMO_NETWORKS.map((network) => (
                <option key={network} value={network}>
                  {network}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="mt-5">
          <Button fullWidth size="lg" loading={paying} disabled={!canPay} onClick={() => void pay()}>
            {`Pay ${formatCurrency(total, { compact: true })}`}
          </Button>
        </div>
      </section>

      <Sheet open={soldOutOpen} onClose={() => setSoldOutOpen(false)} title="Sold out" variant="center">
        <p className="text-body text-textmuted">{soldOutMessage}</p>
        <div className="mt-4">
          <Button fullWidth onClick={() => setSoldOutOpen(false)}>
            Close
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
