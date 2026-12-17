import type { CSSProperties, ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import type { Event, TicketStatus, TicketThemeCustomization } from '../../models';
import type { EventCategory } from '../../models';
import { formatCurrency, formatDateLong, formatTime } from '../../lib/format';
import { CATEGORY_LABELS } from '../../lib/constants';
import { resolveTicketTheme, type ResolvedTicketTheme } from '../../lib/ticketThemes';

const FONT_SANS =
  "'Plus Jakarta Sans', 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const FONT_SERIF = "Georgia, 'Times New Roman', Times, serif";
const FONT_MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

export interface TicketCardTicket {
  id: string;
  qrCode: string;
  holderName: string;
  ticketType: string;
  seatNumber: string;
  price: number;
  ticketNumber: number;
  status?: TicketStatus;
  checkedIn?: boolean;
}

export interface TicketCardBooking {
  id: string;
  status: string;
  quantity: number;
}

export interface TicketCardProps {
  event: Event;
  ticket: TicketCardTicket;
  booking: TicketCardBooking;
  /** Preview mode for organizer theme pickers. */
  sample?: boolean;
  className?: string;
}

function categoryLabel(category: EventCategory): string {
  return CATEGORY_LABELS[category] ?? category.charAt(0).toUpperCase() + category.slice(1);
}

function statusLabel(status: string): string {
  switch (status) {
    case 'confirmed':
      return 'Confirmed';
    case 'pending':
      return 'Payment pending';
    case 'payment_failed':
      return 'Payment failed';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status.charAt(0).toUpperCase() + status.slice(1);
  }
}

function statusColors(status: string, theme: ResolvedTicketTheme): { bg: string; fg: string } {
  if (status === 'confirmed') {
    return { bg: 'rgba(16, 185, 129, 0.16)', fg: theme.solemn ? theme.text : '#047857' };
  }
  if (status === 'cancelled' || status === 'payment_failed') {
    return { bg: 'rgba(220, 38, 38, 0.14)', fg: '#B91C1C' };
  }
  return { bg: 'rgba(245, 158, 11, 0.18)', fg: '#92400E' };
}

// ---------------------------------------------------------------------------
// Pattern layers (pure SVG so they print and rasterise cleanly)
// ---------------------------------------------------------------------------

function PatternLayer({
  pattern,
  theme,
}: {
  pattern: ResolvedTicketTheme['pattern'];
  theme: ResolvedTicketTheme;
}) {
  if (pattern === 'none') return null;
  const stroke = theme.primary;
  const accent = theme.accent;
  const opacity = theme.solemn ? 0.1 : 0.2;
  let content: ReactNode = null;

  switch (pattern) {
    case 'confetti': {
      const pieces = [
        [40, 30, 10, 18], [120, 70, 14, 14], [210, 24, 10, 20], [300, 90, 12, 12],
        [380, 40, 13, 20], [470, 100, 10, 16], [540, 36, 12, 12], [90, 150, 12, 12],
        [260, 170, 10, 18], [440, 190, 14, 14], [560, 170, 10, 18], [170, 240, 14, 14],
        [330, 270, 11, 18], [520, 260, 12, 12], [60, 280, 10, 16],
      ];
      content = pieces.map(([x, y, w, h], i) => (
        <rect
          key={i}
          x={x}
          y={y}
          width={w}
          height={h}
          rx={2}
          fill={i % 3 === 0 ? accent : stroke}
          transform={`rotate(${(i * 37) % 90} ${x + w / 2} ${y + h / 2})`}
        />
      ));
      break;
    }
    case 'music': {
      const notes = ['♪', '♫', '♩', '♬', '♪', '♫', '♩', '♬', '♪', '♫'];
      content = notes.map((glyph, i) => (
        <text
          key={i}
          x={30 + ((i * 67) % 560)}
          y={50 + ((i * 53) % 250)}
          fontSize={26 + (i % 3) * 8}
          fill={i % 2 === 0 ? stroke : accent}
          fontFamily={FONT_SERIF}
          transform={`rotate(${(i % 2 === 0 ? -14 : 12)} ${30 + ((i * 67) % 560)} ${50 + ((i * 53) % 250)})`}
        >
          {glyph}
        </text>
      ));
      break;
    }
    case 'grid':
      content = (
        <g stroke={stroke} strokeWidth={1}>
          {Array.from({ length: 11 }, (_, i) => (
            <line key={`v${i}`} x1={i * 60} y1={0} x2={i * 60} y2={340} />
          ))}
          {Array.from({ length: 7 }, (_, i) => (
            <line key={`h${i}`} x1={0} y1={i * 56} x2={600} y2={i * 56} />
          ))}
        </g>
      );
      break;
    case 'sport':
      content = (
        <g>
          {Array.from({ length: 8 }, (_, i) => (
            <polygon
              key={i}
              points={`${-120 + i * 105},340 ${-60 + i * 105},340 ${40 + i * 105},0 ${-20 + i * 105},0`}
              fill={i % 2 === 0 ? stroke : accent}
            />
          ))}
        </g>
      );
      break;
    case 'floral':
      content = (
        <g>
          {[[70, 70], [530, 90], [130, 270], [470, 260], [300, 40], [340, 300]].map(([cx, cy], i) => (
            <g key={i} transform={`translate(${cx}, ${cy})`}>
              {[0, 60, 120, 180, 240, 300].map((deg) => (
                <ellipse
                  key={deg}
                  cx={0}
                  cy={-15}
                  rx={6}
                  ry={12}
                  fill={i % 2 === 0 ? stroke : accent}
                  transform={`rotate(${deg})`}
                />
              ))}
              <circle r={5} fill={accent} />
            </g>
          ))}
        </g>
      );
      break;
    case 'rays':
      content = (
        <g>
          {Array.from({ length: 9 }, (_, i) => (
            <polygon
              key={i}
              points={`0,0 ${70 + i * 60},0 ${30 + i * 60},340 0,340`}
              fill={i % 2 === 0 ? accent : stroke}
            />
          ))}
        </g>
      );
      break;
    case 'memorial':
      content = (
        <g stroke={stroke} strokeWidth={1.2}>
          {Array.from({ length: 9 }, (_, i) => (
            <line key={i} x1={40 + i * 18} y1={16} x2={40 + i * 18} y2={44} />
          ))}
          <line x1={20} y1={330} x2={580} y2={330} />
          <line x1={20} y1={324} x2={580} y2={324} />
        </g>
      );
      break;
    case 'dots':
      content = (
        <g fill={stroke}>
          {Array.from({ length: 7 }, (_, row) =>
            Array.from({ length: 13 }, (_, col) => (
              <circle
                key={`${row}-${col}`}
                cx={30 + col * 46 + (row % 2) * 23}
                cy={26 + row * 46}
                r={row % 2 === 0 && col % 2 === 0 ? 4 : 2.5}
                fill={col % 3 === 0 ? accent : stroke}
              />
            )),
          )}
        </g>
      );
      break;
    case 'geometric':
      content = (
        <g>
          <polygon points="0,0 190,0 0,170" fill={stroke} />
          <polygon points="600,340 420,340 600,170" fill={accent} />
          <polygon points="420,0 500,0 600,110 600,0" fill={stroke} />
          <polygon points="0,340 90,340 0,240" fill={accent} />
        </g>
      );
      break;
    default:
      content = null;
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 600 340"
      preserveAspectRatio="none"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        opacity,
        pointerEvents: 'none',
      }}
    >
      {content}
    </svg>
  );
}

function Backdrop({ theme }: { theme: ResolvedTicketTheme }) {
  const dark = theme.background.toLowerCase() < '#808080';
  return (
    <>
      {theme.backgroundImageUrl ? (
        <>
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `url("${theme.backgroundImageUrl}")`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              opacity: 0.38,
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: dark ? 'rgba(10, 8, 22, 0.55)' : 'rgba(255, 255, 255, 0.62)',
            }}
          />
        </>
      ) : null}
      <PatternLayer pattern={theme.pattern} theme={theme} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

function BrandLock({
  theme,
  inverted = false,
  size = 'md',
}: {
  theme: ResolvedTicketTheme;
  inverted?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const fg = inverted ? theme.onPrimary : theme.primary;
  const fontSize = size === 'lg' ? 18 : size === 'sm' ? 12 : 14;
  const markSize = size === 'lg' ? 30 : size === 'sm' ? 20 : 24;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
      <span
        aria-hidden="true"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: markSize,
          height: markSize,
          borderRadius: 8,
          background: inverted ? 'rgba(255,255,255,0.18)' : theme.primary,
          color: inverted ? theme.onPrimary : theme.onPrimary,
          fontWeight: 800,
          fontSize: markSize * 0.56,
          fontFamily: FONT_SANS,
          lineHeight: 1,
        }}
      >
        E
      </span>
      <span
        style={{
          fontWeight: 800,
          fontSize,
          letterSpacing: '-0.01em',
          color: fg,
          fontFamily: FONT_SANS,
          lineHeight: 1.1,
        }}
      >
        EventHub
      </span>
    </span>
  );
}

function LogoBadge({ url, label }: { url: string; label: string }) {
  if (!url) return null;
  return (
    <img
      src={url}
      alt={label}
      crossOrigin="anonymous"
      style={{
        maxHeight: 40,
        maxWidth: 110,
        objectFit: 'contain',
        borderRadius: 6,
        background: 'rgba(255,255,255,0.85)',
        padding: 3,
      }}
    />
  );
}

function StatusPill({
  status,
  theme,
  onDark = false,
}: {
  status: string;
  theme: ResolvedTicketTheme;
  onDark?: boolean;
}) {
  const colors = statusColors(status, theme);
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '3px 10px',
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: '0.02em',
        background: onDark ? 'rgba(255,255,255,0.18)' : colors.bg,
        color: onDark ? theme.onPrimary : colors.fg,
        fontFamily: FONT_SANS,
        whiteSpace: 'nowrap',
      }}
    >
      {statusLabel(status)}
    </span>
  );
}

function QrBlock({
  qrCode,
  size,
  theme,
}: {
  qrCode: string;
  size: number;
  theme: ResolvedTicketTheme;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <div
        style={{
          padding: 7,
          borderRadius: 14,
          background: '#FFFFFF',
          border: `1px solid ${theme.border}`,
          boxShadow: '0 4px 14px rgba(15, 10, 30, 0.08)',
          lineHeight: 0,
        }}
      >
        <QRCodeSVG
          value={qrCode}
          size={size}
          level="M"
          fgColor="#111827"
          bgColor="#FFFFFF"
          marginSize={1}
        />
      </div>
      <span
        style={{
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: theme.textMuted,
          fontFamily: FONT_SANS,
        }}
      >
        Scan to verify
      </span>
    </div>
  );
}

function Field({
  label,
  value,
  theme,
  mono = false,
  prominent = false,
}: {
  label: string;
  value: string;
  theme: ResolvedTicketTheme;
  mono?: boolean;
  prominent?: boolean;
}) {
  if (!value) return null;
  return (
    <div style={{ minWidth: 0 }}>
      <div
        style={{
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: theme.textMuted,
          fontFamily: FONT_SANS,
          marginBottom: 2,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: prominent ? 16 : 12.5,
          fontWeight: prominent ? 800 : 600,
          color: theme.text,
          fontFamily: mono ? FONT_MONO : 'inherit',
          wordBreak: 'break-word',
          lineHeight: 1.3,
        }}
      >
        {value}
      </div>
    </div>
  );
}

function HolderBlock({
  holderName,
  theme,
  light = false,
}: {
  holderName: string;
  theme: ResolvedTicketTheme;
  light?: boolean;
}) {
  return (
    <div
      style={{
        padding: light ? '10px 14px' : '10px 12px',
        borderRadius: 12,
        background: light ? 'rgba(255,255,255,0.16)' : theme.soft,
        border: light ? '1px solid rgba(255,255,255,0.22)' : `1px solid ${theme.border}`,
      }}
    >
      <div
        style={{
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          color: light ? 'rgba(255,255,255,0.78)' : theme.textMuted,
          fontFamily: FONT_SANS,
          marginBottom: 2,
        }}
      >
        Ticket holder
      </div>
      <div
        style={{
          fontSize: 17,
          fontWeight: 800,
          color: light ? theme.onPrimary : theme.text,
          lineHeight: 1.2,
          wordBreak: 'break-word',
        }}
      >
        {holderName || 'Attendee'}
      </div>
    </div>
  );
}

function SharedDetails({
  event,
  ticket,
  booking,
  theme,
  showRefs = true,
  grid = true,
}: {
  event: Event;
  ticket: TicketCardTicket;
  booking: TicketCardBooking;
  theme: ResolvedTicketTheme;
  showRefs?: boolean;
  grid?: boolean;
}) {
  const category = event.category;
  const ticketCount =
    booking.quantity > 1 ? `Ticket ${ticket.ticketNumber} of ${booking.quantity}` : '1 ticket';
  const venue = event.venueAddress && event.venueAddress !== event.venue
    ? `${event.venue} · ${event.venueAddress}`
    : event.venue;
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: grid ? 'repeat(2, minmax(0, 1fr))' : undefined,
        gap: 10,
        minWidth: 0,
      }}
    >
      <Field label="Date" value={formatDateLong(event.date)} theme={theme} />
      <Field label="Time" value={formatTime(event.date)} theme={theme} />
      <Field label="Venue" value={venue} theme={theme} />
      <Field label="Category" value={categoryLabel(category)} theme={theme} />
      <Field label="Ticket type" value={ticket.ticketType || 'General admission'} theme={theme} />
      {ticket.seatNumber ? <Field label="Seat" value={ticket.seatNumber} theme={theme} prominent /> : null}
      <Field
        label="Price"
        value={ticket.price > 0 ? formatCurrency(ticket.price) : 'Free'}
        theme={theme}
      />
      <Field label="Ticket count" value={ticketCount} theme={theme} />
      {showRefs ? (
        <>
          <Field label="Ticket ID" value={ticket.id} theme={theme} mono prominent />
          <Field label="Booking reference" value={booking.id} theme={theme} mono />
        </>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Layouts
// ---------------------------------------------------------------------------

interface LayoutProps {
  event: Event;
  ticket: TicketCardTicket;
  booking: TicketCardBooking;
  theme: ResolvedTicketTheme;
  sample?: boolean;
}

function TicketRoot({
  theme,
  ticket,
  sample,
  serif,
  children,
  className = '',
  padding = 0,
}: {
  theme: ResolvedTicketTheme;
  ticket: TicketCardTicket;
  sample?: boolean;
  serif: boolean;
  children: ReactNode;
  className?: string;
  padding?: number;
}) {
  const voided = ticket.status === 'void' || ticket.status === 'cancelled';
  const style: CSSProperties = {
    position: 'relative',
    width: '100%',
    maxWidth: 720,
    margin: '0 auto',
    boxSizing: 'border-box',
    background: theme.background,
    color: theme.text,
    borderRadius: 22,
    overflow: 'hidden',
    border: `1px solid ${theme.border}`,
    fontFamily: serif ? FONT_SERIF : FONT_SANS,
    padding,
  };
  return (
    <div
      className={`ticket-card ticket-card--${theme.layout} ${className}`}
      data-ticket-id={ticket.id}
      data-ticket-layout={theme.layout}
      data-ticket-category={theme.category}
      data-testid={`ticket-card-${ticket.id}`}
      style={style}
    >
      <Backdrop theme={theme} />
      <div style={{ position: 'relative', zIndex: 2 }}>
        {children}
      </div>
      {sample ? (
        <div
          style={{
            position: 'absolute',
            top: 10,
            right: 10,
            zIndex: 5,
            background: 'rgba(15,23,42,0.72)',
            color: '#FFFFFF',
            fontSize: 9,
            fontWeight: 800,
            letterSpacing: '0.14em',
            padding: '3px 8px',
            borderRadius: 999,
            fontFamily: FONT_SANS,
          }}
        >
          PREVIEW
        </div>
      ) : null}
      {voided ? (
        <div
          aria-label="Ticket void"
          style={{
            position: 'absolute',
            top: '42%',
            left: '50%',
            transform: 'translate(-50%, -50%) rotate(-14deg)',
            zIndex: 6,
            border: '4px solid rgba(185, 28, 28, 0.75)',
            color: 'rgba(185, 28, 28, 0.85)',
            background: 'rgba(255,255,255,0.82)',
            padding: '4px 22px',
            borderRadius: 10,
            fontSize: 30,
            fontWeight: 900,
            letterSpacing: '0.18em',
            fontFamily: FONT_SANS,
            pointerEvents: 'none',
          }}
        >
          VOID
        </div>
      ) : null}
    </div>
  );
}

function ClassicLayout({ event, ticket, booking, theme, sample }: LayoutProps) {
  const dark = theme.text !== '#15121F' && theme.text !== '#111827';
  const headerGradient = `linear-gradient(135deg, ${theme.primary} 0%, ${theme.secondary} 100%)`;
  return (
    <TicketRoot theme={theme} ticket={ticket} sample={sample} serif={false}>
      <div
        style={{
          background: headerGradient,
          color: theme.onPrimary,
          padding: '16px 22px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <BrandLock theme={theme} inverted />
          <LogoBadge url={theme.eventLogoUrl} label="Event logo" />
          <LogoBadge url={theme.organizerLogoUrl} label="Organizer logo" />
        </div>
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            padding: '4px 10px',
            borderRadius: 999,
            background: 'rgba(255,255,255,0.18)',
            color: theme.onPrimary,
            fontFamily: FONT_SANS,
          }}
        >
          {categoryLabel(event.category)}
        </span>
      </div>

      <div style={{ padding: '18px 22px 4px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0, flex: '1 1 260px' }}>
            <h2
              style={{
                margin: 0,
                fontSize: 26,
                lineHeight: 1.15,
                fontWeight: 800,
                color: theme.text,
                letterSpacing: '-0.015em',
                wordBreak: 'break-word',
              }}
            >
              {event.title}
            </h2>
            {event.programme ? (
              <p style={{ margin: '4px 0 0', fontSize: 12, fontWeight: 600, color: theme.textMuted }}>
                {event.programme}
              </p>
            ) : null}
          </div>
          <StatusPill status={booking.status} theme={theme} />
        </div>
      </div>

      <div
        style={{
          padding: '14px 22px 20px',
          display: 'flex',
          gap: 20,
          flexWrap: 'wrap',
          alignItems: 'flex-start',
        }}
      >
        <div style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <HolderBlock holderName={ticket.holderName} theme={theme} />
          <SharedDetails event={event} ticket={ticket} booking={booking} theme={theme} />
        </div>
        <div
          style={{
            flex: '0 1 165px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
            margin: '0 auto',
          }}
        >
          <QrBlock qrCode={ticket.qrCode} size={136} theme={theme} />
          <div
            style={{
              fontFamily: FONT_MONO,
              fontSize: 10.5,
              color: theme.textMuted,
              textAlign: 'center',
              wordBreak: 'break-all',
            }}
          >
            {ticket.qrCode}
          </div>
        </div>
      </div>

      <div
        style={{
          borderTop: `2px dashed ${theme.border}`,
          padding: '10px 22px 14px',
          display: 'flex',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
          fontSize: 10.5,
          color: theme.textMuted,
          fontFamily: FONT_SANS,
        }}
      >
        <span>
          <strong style={{ color: theme.text }}>Ticket ID:</strong> {ticket.id}
        </span>
        <span>
          <strong style={{ color: theme.text }}>Booking:</strong> {booking.id}
        </span>
        <span>{dark ? 'Keep this ticket handy at the gate.' : 'Present this QR at the gate.'}</span>
      </div>
    </TicketRoot>
  );
}

function SplitLayout({ event, ticket, booking, theme, sample }: LayoutProps) {
  const gradient = `linear-gradient(160deg, ${theme.primary} 0%, ${theme.secondary} 100%)`;
  return (
    <TicketRoot theme={theme} ticket={ticket} sample={sample} serif={false}>
      <div style={{ display: 'flex', flexWrap: 'wrap', minHeight: 300 }}>
        <div
          style={{
            flex: '1 1 220px',
            minWidth: 210,
            background: gradient,
            color: theme.onPrimary,
            padding: '20px 20px 22px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 16,
            position: 'relative',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <BrandLock theme={theme} inverted />
              <LogoBadge url={theme.eventLogoUrl} label="Event logo" />
              <LogoBadge url={theme.organizerLogoUrl} label="Organizer logo" />
            </div>
            <span
              style={{
                alignSelf: 'flex-start',
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                padding: '4px 9px',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.18)',
                color: theme.onPrimary,
                fontFamily: FONT_SANS,
              }}
            >
              {categoryLabel(event.category)}
            </span>
            <h2
              style={{
                margin: 0,
                fontSize: 25,
                lineHeight: 1.15,
                fontWeight: 800,
                color: theme.onPrimary,
                letterSpacing: '-0.015em',
                wordBreak: 'break-word',
              }}
            >
              {event.title}
            </h2>
            {event.programme ? (
              <p style={{ margin: 0, fontSize: 12, color: 'rgba(255,255,255,0.82)', fontWeight: 600 }}>
                {event.programme}
              </p>
            ) : null}
          </div>
          <HolderBlock holderName={ticket.holderName} theme={theme} light />
        </div>

        <div
          style={{
            flex: '1 1 340px',
            minWidth: 0,
            padding: '18px 20px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: theme.textMuted, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              Admission ticket
            </span>
            <StatusPill status={booking.status} theme={theme} />
          </div>
          <SharedDetails event={event} ticket={ticket} booking={booking} theme={theme} />
          <div
            style={{
              borderTop: `2px dashed ${theme.border}`,
              paddingTop: 12,
              display: 'flex',
              gap: 14,
              alignItems: 'center',
              flexWrap: 'wrap',
            }}
          >
            <QrBlock qrCode={ticket.qrCode} size={112} theme={theme} />
            <div style={{ minWidth: 0, flex: '1 1 150px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <Field label="Ticket ID" value={ticket.id} theme={theme} mono prominent />
              <Field label="Booking reference" value={booking.id} theme={theme} mono />
              <div style={{ fontFamily: FONT_MONO, fontSize: 10, color: theme.textMuted, wordBreak: 'break-all' }}>
                {ticket.qrCode}
              </div>
            </div>
          </div>
        </div>
      </div>
    </TicketRoot>
  );
}

function MinimalLayout({ event, ticket, booking, theme, sample }: LayoutProps) {
  return (
    <TicketRoot theme={theme} ticket={ticket} sample={sample} serif={false} padding={0}>
      <div style={{ height: 5, background: `linear-gradient(90deg, ${theme.primary}, ${theme.accent})` }} />
      <div style={{ padding: '20px 24px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <BrandLock theme={theme} />
            <LogoBadge url={theme.eventLogoUrl} label="Event logo" />
            <LogoBadge url={theme.organizerLogoUrl} label="Organizer logo" />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: theme.textMuted }}>
              {categoryLabel(event.category)}
            </span>
            <StatusPill status={booking.status} theme={theme} />
          </div>
        </div>

        <div>
          <h2
            style={{
              margin: 0,
              fontSize: 27,
              lineHeight: 1.12,
              fontWeight: 800,
              color: theme.text,
              letterSpacing: '-0.02em',
              wordBreak: 'break-word',
            }}
          >
            {event.title}
          </h2>
          {event.programme ? (
            <p style={{ margin: '4px 0 0', fontSize: 12, color: theme.textMuted, fontWeight: 600 }}>
              {event.programme}
            </p>
          ) : null}
        </div>

        <HolderBlock holderName={ticket.holderName} theme={theme} />

        <div
          style={{
            display: 'flex',
            gap: 18,
            flexWrap: 'wrap',
            alignItems: 'flex-start',
            borderTop: `1px solid ${theme.border}`,
            paddingTop: 14,
          }}
        >
          <div style={{ flex: '1 1 300px', minWidth: 0 }}>
            <SharedDetails event={event} ticket={ticket} booking={booking} theme={theme} />
          </div>
          <div style={{ margin: '0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            <QrBlock qrCode={ticket.qrCode} size={118} theme={theme} />
            <div style={{ fontFamily: FONT_MONO, fontSize: 9.5, color: theme.textMuted, wordBreak: 'break-all', maxWidth: 150, textAlign: 'center' }}>
              {ticket.qrCode}
            </div>
          </div>
        </div>
      </div>
    </TicketRoot>
  );
}

function BoldLayout({ event, ticket, booking, theme, sample }: LayoutProps) {
  const gradient = `linear-gradient(135deg, ${theme.primary} 0%, ${theme.secondary} 100%)`;
  return (
    <TicketRoot theme={theme} ticket={ticket} sample={sample} serif={false}>
      <div
        style={{
          position: 'relative',
          background: gradient,
          color: theme.onPrimary,
          padding: '18px 22px 22px',
          overflow: 'hidden',
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            right: -40,
            bottom: -70,
            width: 200,
            height: 200,
            borderRadius: '50%',
            background: theme.accent,
            opacity: 0.28,
          }}
        />
        <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <BrandLock theme={theme} inverted />
            <LogoBadge url={theme.eventLogoUrl} label="Event logo" />
            <LogoBadge url={theme.organizerLogoUrl} label="Organizer logo" />
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                padding: '4px 10px',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.2)',
                color: theme.onPrimary,
              }}
            >
              {categoryLabel(event.category)}
            </span>
            <StatusPill status={booking.status} theme={theme} onDark />
          </div>
        </div>
        <h2
          style={{
            position: 'relative',
            margin: '16px 0 0',
            fontSize: 31,
            lineHeight: 1.05,
            fontWeight: 900,
            letterSpacing: '-0.01em',
            textTransform: 'uppercase',
            color: theme.onPrimary,
            wordBreak: 'break-word',
          }}
        >
          {event.title}
        </h2>
        {event.programme ? (
          <p style={{ position: 'relative', margin: '6px 0 0', fontSize: 12.5, fontWeight: 700, color: 'rgba(255,255,255,0.85)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            {event.programme}
          </p>
        ) : null}
      </div>

      <div style={{ padding: '18px 22px 20px', display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <HolderBlock holderName={ticket.holderName} theme={theme} />
          <SharedDetails event={event} ticket={ticket} booking={booking} theme={theme} />
        </div>
        <div style={{ margin: '0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
          <QrBlock qrCode={ticket.qrCode} size={132} theme={theme} />
          <div style={{ fontFamily: FONT_MONO, fontSize: 10, color: theme.textMuted, wordBreak: 'break-all', maxWidth: 160, textAlign: 'center' }}>
            {ticket.qrCode}
          </div>
        </div>
      </div>
    </TicketRoot>
  );
}

function ElegantLayout({ event, ticket, booking, theme, sample }: LayoutProps) {
  const serif = true;
  const ornament = (
    <span aria-hidden="true" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: theme.accent }}>
      <span style={{ width: 42, height: 1, background: theme.accent, display: 'inline-block' }} />
      <span style={{ fontSize: 12 }}>◆</span>
      <span style={{ width: 42, height: 1, background: theme.accent, display: 'inline-block' }} />
    </span>
  );
  return (
    <TicketRoot theme={theme} ticket={ticket} sample={sample} serif={serif} padding={10}>
      <div
        style={{
          position: 'relative',
          zIndex: 3,
          border: `1px solid ${theme.border}`,
          borderRadius: 14,
          padding: '18px 20px 20px',
          background: 'rgba(255,255,255,0.55)',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <BrandLock theme={theme} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <LogoBadge url={theme.eventLogoUrl} label="Event logo" />
            <LogoBadge url={theme.organizerLogoUrl} label="Organizer logo" />
            <StatusPill status={booking.status} theme={theme} />
          </div>
        </div>

        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.18em', textTransform: 'uppercase', color: theme.textMuted, fontFamily: FONT_SANS }}>
            {categoryLabel(event.category)} · Admission
          </div>
          <h2
            style={{
              margin: '6px 0 4px',
              fontSize: 28,
              lineHeight: 1.15,
              fontWeight: 700,
              color: theme.text,
              letterSpacing: '0.01em',
              wordBreak: 'break-word',
            }}
          >
            {event.title}
          </h2>
          {event.programme ? (
            <p style={{ margin: '0 0 6px', fontSize: 12.5, fontStyle: 'italic', color: theme.textMuted }}>
              {event.programme}
            </p>
          ) : null}
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}>{ornament}</div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <HolderBlock holderName={ticket.holderName} theme={theme} />
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
            gap: 10,
            textAlign: 'center',
          }}
        >
          <Field label="Date" value={formatDateLong(event.date)} theme={theme} />
          <Field label="Time" value={formatTime(event.date)} theme={theme} />
          <Field
            label="Venue"
            value={event.venueAddress && event.venueAddress !== event.venue ? `${event.venue}, ${event.venueAddress}` : event.venue}
            theme={theme}
          />
          <Field label="Ticket type" value={ticket.ticketType || 'General admission'} theme={theme} />
          <Field
            label="Price"
            value={ticket.price > 0 ? formatCurrency(ticket.price) : 'Free'}
            theme={theme}
          />
          {ticket.seatNumber ? <Field label="Seat" value={ticket.seatNumber} theme={theme} prominent /> : null}
          <Field
            label="Ticket count"
            value={booking.quantity > 1 ? `Ticket ${ticket.ticketNumber} of ${booking.quantity}` : '1 ticket'}
            theme={theme}
          />
        </div>

        <div
          style={{
            borderTop: `1px solid ${theme.border}`,
            paddingTop: 12,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 22,
            flexWrap: 'wrap',
          }}
        >
          <QrBlock qrCode={ticket.qrCode} size={120} theme={theme} />
          <div style={{ minWidth: 0, maxWidth: 280, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>
              <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: theme.textMuted, fontFamily: FONT_SANS }}>
                Ticket ID
              </div>
              <div style={{ fontFamily: FONT_MONO, fontSize: 13.5, fontWeight: 700, color: theme.text, wordBreak: 'break-all' }}>
                {ticket.id}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: theme.textMuted, fontFamily: FONT_SANS }}>
                Booking reference
              </div>
              <div style={{ fontFamily: FONT_MONO, fontSize: 12, fontWeight: 600, color: theme.text, wordBreak: 'break-all' }}>
                {booking.id}
              </div>
            </div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 9.5, color: theme.textMuted, wordBreak: 'break-all' }}>
              {ticket.qrCode}
            </div>
          </div>
        </div>
      </div>
    </TicketRoot>
  );
}

export function TicketCard({ event, ticket, booking, sample }: TicketCardProps) {
  const theme = resolveTicketTheme(event.category, event.ticketTheme);
  const layout = theme.layout;
  const props: LayoutProps = { event, ticket, booking, theme, sample };
  if (layout === 'split') return <SplitLayout {...props} />;
  if (layout === 'minimal') return <MinimalLayout {...props} />;
  if (layout === 'bold') return <BoldLayout {...props} />;
  if (layout === 'elegant') return <ElegantLayout {...props} />;
  return <ClassicLayout {...props} />;
}

/** Convenience helper for organizer previews / placeholders. */
export function sampleTicketProps(event: Event): { ticket: TicketCardTicket; booking: TicketCardBooking } {
  const tierName = event.ticketTypes[0]?.name ?? 'General admission';
  const price = event.ticketTypes[0]?.effectivePrice ?? 0;
  return {
    ticket: {
      id: 'tkt-sample-001',
      qrCode: 'qr-sample-preview-verification',
      holderName: 'Ama Mensah',
      ticketType: tierName,
      seatNumber: 'S-12',
      price,
      ticketNumber: 1,
      status: 'valid',
      checkedIn: false,
    },
    booking: { id: 'bkg-sample-001', status: 'confirmed', quantity: 1 },
  };
}

/** Theme only preview (no event instance yet) — builds a lightweight Event. */
export function previewTheme(
  category: EventCategory,
  customization: TicketThemeCustomization | undefined,
): ResolvedTicketTheme {
  return resolveTicketTheme(category, customization);
}
