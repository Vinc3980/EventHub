import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Add,
  ArrowLeft2,
  ArrowRight2,
  Briefcase,
  Building,
  Call,
  Cup,
  Minus,
  People,
  Personalcard,
  TagUser,
  TickCircle,
  User,
} from 'iconsax-react';
import {
  Button,
  Chip,
  ErrorState,
  Field,
  Input,
  Skeleton,
} from '../../components/ui';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { useLive } from '../../db/live';
import {
  DiscountService,
  EventService,
  InvalidCodeException,
  RegistrationService,
  SoldOutException,
} from '../../services';
import {
  Event,
  Registration,
  type DiscountCode,
  type EventCategory,
  type EventTicket,
} from '../../models';
import { formatCurrency, formatDateLong } from '../../lib/format';

const GENDERS = ['Male', 'Female', 'Non-binary', 'Prefer not to say'];

const RELATIONSHIP_CONFIG: Record<EventCategory, { label: string; options: string[] }> = {
  wedding: { label: 'Relationship to the couple', options: ['Family', 'Friend', 'Colleague', 'Wedding party', 'Vendor', 'Other'] },
  funeral: { label: 'Relationship to the family', options: ['Family', 'Friend', 'Colleague', 'Church / group', 'Sympathiser', 'Other'] },
  corporate: { label: 'Delegate type', options: ['Delegate', 'Speaker', 'Sponsor', 'Press', 'Vendor', 'Other'] },
  social: { label: 'Attendee type', options: ['Family', 'Friend', 'Colleague', 'VIP', 'Vendor', 'Other'] },
};

interface FieldErrors {
  fullName: string | null;
  phone: string | null;
  attendeeType: string | null;
  organization: string | null;
}

const EMPTY_ERRORS: FieldErrors = { fullName: null, phone: null, attendeeType: null, organization: null };

function countDigits(value: string): number {
  return value.replace(/[\s-]/g, '').replace(/\D/g, '').length;
}

function ChoiceRow({
  label, icon, options, value, onChange, error,
}: { label: string; icon: React.ReactNode; options: string[]; value: string; onChange: (next: string) => void; error?: string | null; }) {
  return (
    <div className="min-w-0">
      <p className="mb-2 flex items-center gap-2 text-caption font-semibold text-textmuted">
        <span className="[&>svg]:block">{icon}</span>
        {label}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <Chip key={option} selected={value === option} onClick={() => onChange(option)}>
            {value === option && <TickCircle size={14} className="shrink-0" />}
            {option}
          </Chip>
        ))}
      </div>
      {error && <p className="mt-1.5 text-caption text-danger">{error}</p>}
    </div>
  );
}

type StepId = 'personal' | 'guest' | 'tickets' | 'review';

export default function RegistrationScreen() {
  const { eventId = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { uid } = useAuth();
  const { error: showError, toast } = useToast();

  const preselectedTier = typeof (location.state as { tier?: string } | null)?.tier === 'string'
    ? ((location.state as { tier?: string }).tier as string)
    : '';

  const eventService = useMemo(() => new EventService(), []);
  const registrationService = useMemo(() => new RegistrationService(), []);
  const discountService = useMemo(() => new DiscountService(), []);

  const { data: event, loading, error } = useLive<Event | null>(() => eventService.getEvent(eventId), [eventId]);

  const [stepIndex, setStepIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [tierName, setTierName] = useState(preselectedTier);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('');
  const [dietary, setDietary] = useState('');
  const [attendeeType, setAttendeeType] = useState('');
  const [guestCount, setGuestCount] = useState(0);
  const [organization, setOrganization] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [errors, setErrors] = useState<FieldErrors>(EMPTY_ERRORS);
  const [discountCode, setDiscountCode] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState<DiscountCode | null>(null);
  const [discountError, setDiscountError] = useState<string | null>(null);
  const [discountLoading, setDiscountLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const category: EventCategory = event?.category ?? 'social';
  const relationship = RELATIONSHIP_CONFIG[category];

  useEffect(() => { setAttendeeType(''); }, [category]);

  useEffect(() => {
    if (!dirty || submitting) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty, submitting]);

  useEffect(() => { headingRef.current?.focus(); }, [stepIndex]);

  const steps: { id: StepId; label: string; description: string }[] = [
    { id: 'personal', label: 'Personal details', description: 'Tell us who is attending.' },
    { id: 'guest', label: 'Guest information', description: 'Add visit and guest details for this event.' },
    { id: 'tickets', label: 'Ticket selection', description: 'Choose your ticket and review the total.' },
    { id: 'review', label: 'Review and confirm', description: 'Check everything before you continue.' },
  ];

  const ticket: EventTicket | null = useMemo(() => {
    if (!event || event.ticketTypes.length === 0) return null;
    const chosen = event.ticketTypes.find((tier) => tier.name === tierName);
    return chosen ?? event.ticketTypes[0];
  }, [event, tierName]);

  const originalPrice = ticket?.effectivePrice ?? 0;
  const discountedPrice = appliedDiscount && originalPrice > 0
    ? Math.floor(originalPrice * (1 - appliedDiscount.percentOff / 100))
    : originalPrice;
  const isFree = originalPrice <= 0;
  const ctaLabel = isFree ? 'Confirm registration' : `Continue to payment: ${formatCurrency(discountedPrice)}`;

  const markDirty = () => { if (!dirty) setDirty(true); };

  async function validateDiscount() {
    const code = discountCode.trim();
    if (code.length === 0) return;
    setDiscountLoading(true);
    setDiscountError(null);
    try {
      const discount = await discountService.validateCode(eventId, code);
      setAppliedDiscount(discount);
      setDiscountError(null);
    } catch (err) {
      setAppliedDiscount(null);
      setDiscountError(err instanceof InvalidCodeException ? err.message : 'Could not validate discount code.');
    } finally {
      setDiscountLoading(false);
    }
  }

  function removeDiscount() {
    setAppliedDiscount(null);
    setDiscountCode('');
    setDiscountError(null);
  }

  function validatePersonal(): boolean {
    const next = { ...errors, fullName: fullName.trim().length === 0 ? 'Add your full name' : null, phone: countDigits(phone) >= 9 ? null : 'Add a valid phone number' };
    setErrors(next);
    if (next.fullName || next.phone) { toast('Please fix the highlighted fields.', 'error'); return false; }
    return true;
  }

  function validateGuest(): boolean {
    const next = {
      ...errors,
      attendeeType: attendeeType.length === 0 ? 'Choose one.' : null,
      organization: category === 'corporate' && organization.trim().length === 0 ? 'Add your company name' : null,
    };
    setErrors(next);
    if (next.attendeeType || next.organization) { toast('Please fix the highlighted fields.', 'error'); return false; }
    return true;
  }

  function validateTickets(): boolean {
    if (!ticket) { toast('Select a ticket to continue.', 'error'); return false; }
    return true;
  }

  function goNext() {
    const step = steps[stepIndex]?.id;
    if (step === 'personal' && !validatePersonal()) return;
    if (step === 'guest' && !validateGuest()) return;
    if (step === 'tickets' && !validateTickets()) return;
    setDirection(1);
    setStepIndex((i) => Math.min(steps.length - 1, i + 1));
  }

  function goBack() {
    if (stepIndex === 0) {
      if (dirty && !window.confirm('Leave registration? Your details will be lost.')) return;
      navigate(-1);
      return;
    }
    setDirection(-1);
    setStepIndex((i) => Math.max(0, i - 1));
  }

  async function submit(eventForm: FormEvent<HTMLFormElement>) {
    eventForm.preventDefault();
    if (submitting || !uid || !ticket) return;
    if (!validatePersonal() || !validateGuest() || !validateTickets()) {
      // jump to first invalid step
      if (!validatePersonal()) { setDirection(-1); setStepIndex(0); return; }
      if (!validateGuest()) { setDirection(-1); setStepIndex(1); return; }
      return;
    }
    setSubmitting(true);
    try {
      const registration = new Registration({
        id: '',
        eventId,
        userId: uid,
        fullName: fullName.trim(),
        phone: phone.trim(),
        invitedGuestCount: guestCount,
        gender,
        dietary: dietary.trim(),
        attendeeType,
        organization: organization.trim(),
        jobTitle: jobTitle.trim(),
        emergencyContact: emergencyContact.trim(),
        emergencyPhone: emergencyPhone.trim(),
        ticketType: ticket.name,
      });

      const regId = await registrationService.submitRegistration(registration);

      if (ticket.effectivePrice > 0) {
        const { bookingId } = await registrationService.requestMomoPayment({
          regId,
          eventId,
          userId: uid,
          amount: discountedPrice,
        });
        setDirty(false);
        navigate(`/event/${eventId}/pay/${bookingId}`, {
          replace: true,
          state: { originalAmount: ticket.effectivePrice, discountCodeId: appliedDiscount?.id },
        });
        return;
      }

      const booking = await registrationService.confirmFreeBooking({
        regId,
        eventId,
        userId: uid,
        discountCodeId: appliedDiscount?.id,
      });
      setDirty(false);
      navigate(`/booking/${booking.id}`, { replace: true });
    } catch (err) {
      setSubmitting(false);
      if (err instanceof SoldOutException) {
        showError(err.message);
      } else {
        showError(`Registration failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading registration">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Could not load event." onRetry={() => undefined} />;
  }

  const current = steps[stepIndex];

  return (
    <form className="animate-fadeup pb-4" onSubmit={submit} noValidate>
      <div className="mx-auto max-w-[860px]">
        {event && (
          <div className="rounded-[20px] border border-border bg-surface p-5 shadow-card">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-primary">Event registration</p>
            <h1 className="mt-2 truncate text-subtitle font-extrabold text-textprimary">{event.title}</h1>
            <p className="mt-1 truncate text-caption text-textmuted">{formatDateLong(event.date)} · {event.venue}</p>
          </div>
        )}

        <div className="mt-5 rounded-[20px] border border-border bg-surface shadow-card">
          <div className="border-b border-border px-5 py-5 tablet:px-6">
            <div className="flex items-center justify-between gap-3">
              <p className="text-caption font-semibold text-textmuted">Step {stepIndex + 1} of {steps.length}</p>
              <p className="text-caption font-semibold text-primary">{current.label}</p>
            </div>
            <div className="mt-4 grid grid-cols-4 gap-2" aria-label="Registration progress">
              {steps.map((step, i) => {
                const state = i === stepIndex ? 'current' : i < stepIndex ? 'done' : 'todo';
                return (
                  <div key={step.id} className="min-w-0">
                    <div className={`h-1.5 rounded-full ${state === 'todo' ? 'bg-border' : 'bg-primary'} ${state === 'current' ? '' : state === 'done' ? 'opacity-70' : ''}`} />
                    <p className={`mt-2 truncate text-[11px] font-semibold ${state === 'todo' ? 'text-textmuted' : 'text-primary'}`}>{step.label}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="px-5 py-6 tablet:px-6">
            <div key={current.id} className={direction === 1 ? 'motion-page-enter' : 'animate-fadeup'}>
              <h2 ref={headingRef} tabIndex={-1} className="text-title font-extrabold text-textprimary outline-none">{current.label}</h2>
              <p className="mt-1 text-body text-textmuted">{current.description}</p>

              {current.id === 'personal' && (
                <div className="mt-6 space-y-5">
                  <div className="grid gap-4 tablet:grid-cols-2">
                    <Field label="Full name" required error={errors.fullName}>
                      <Input leading={<User size={18} />} placeholder="Full name" autoComplete="name" value={fullName} invalid={errors.fullName != null}
                        onChange={(e) => { markDirty(); setFullName(e.target.value); if (errors.fullName) setErrors({ ...errors, fullName: null }); }} />
                    </Field>
                    <Field label="Phone number" required error={errors.phone}>
                      <Input leading={<Call size={18} />} placeholder="024 000 0000" inputMode="tel" autoComplete="tel" value={phone} invalid={errors.phone != null}
                        onChange={(e) => { markDirty(); setPhone(e.target.value); if (errors.phone) setErrors({ ...errors, phone: null }); }} />
                    </Field>
                  </div>
                  <ChoiceRow label="Gender" icon={<Personalcard size={16} />} options={GENDERS} value={gender} onChange={(v) => { markDirty(); setGender(v); }} />
                  <Field label="Dietary requirements / allergies" hint="Optional. Shared with the organizer (catering).">
                    <Input leading={<Cup size={18} />} placeholder="e.g. no nuts, vegetarian" value={dietary} onChange={(e) => { markDirty(); setDietary(e.target.value); }} />
                  </Field>
                </div>
              )}

              {current.id === 'guest' && (
                <div className="mt-6 space-y-5">
                  <div className="flex items-center justify-between gap-3 rounded-base border border-border bg-neutralbg/40 px-4 py-3">
                    <span className="min-w-0 text-body text-textprimary">Guests you&apos;re bringing</span>
                    <span className="flex shrink-0 items-center gap-1 rounded-pill bg-surface p-1 border border-border">
                      <button type="button" aria-label="Remove guest" disabled={guestCount === 0} onClick={() => { markDirty(); setGuestCount((count) => Math.max(0, count - 1)); }} className="flex h-8 w-8 items-center justify-center rounded-full text-primary transition-colors duration-200 disabled:text-neutral">
                        <Minus size={16} />
                      </button>
                      <span className="w-6 text-center text-body font-bold text-textprimary">{guestCount}</span>
                      <button type="button" aria-label="Add guest" onClick={() => { markDirty(); setGuestCount((count) => count + 1); }} className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-white transition-[filter] duration-200 hover:brightness-95">
                        <Add size={16} />
                      </button>
                    </span>
                  </div>

                  <ChoiceRow label={relationship.label} icon={<TagUser size={16} />} options={relationship.options} value={attendeeType} onChange={(v) => { markDirty(); setAttendeeType(v); if (errors.attendeeType) setErrors({ ...errors, attendeeType: null }); }} error={errors.attendeeType} />

                  {category === 'corporate' && (
                    <div className="grid gap-4 tablet:grid-cols-2">
                      <Field label="Company name" required error={errors.organization}>
                        <Input leading={<Building size={18} />} placeholder="Company name" value={organization} invalid={errors.organization != null} onChange={(e) => { markDirty(); setOrganization(e.target.value); if (errors.organization) setErrors({ ...errors, organization: null }); }} />
                      </Field>
                      <Field label="Job title">
                        <Input leading={<Briefcase size={18} />} placeholder="Job title" value={jobTitle} onChange={(e) => { markDirty(); setJobTitle(e.target.value); }} />
                      </Field>
                    </div>
                  )}

                  {category === 'funeral' && (
                    <Field label="Group or church" hint="Optional. For example: church group or family union.">
                      <Input leading={<People size={18} />} placeholder="Group or church" value={organization} onChange={(e) => { markDirty(); setOrganization(e.target.value); }} />
                    </Field>
                  )}

                  {category === 'social' && (
                    <Field label="Table or group name" hint="Optional. For table seating.">
                      <Input leading={<People size={18} />} placeholder="Table or group name" value={organization} onChange={(e) => { markDirty(); setOrganization(e.target.value); }} />
                    </Field>
                  )}

                  <div className="border-t border-border pt-5">
                    <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.1em] text-textmuted">Emergency contact (optional)</p>
                    <div className="grid gap-4 tablet:grid-cols-2">
                      <Field label="Contact name" hint="Only used on the event day.">
                        <Input leading={<User size={18} />} placeholder="Contact name" autoComplete="name" value={emergencyContact} onChange={(e) => { markDirty(); setEmergencyContact(e.target.value); }} />
                      </Field>
                      <Field label="Contact number" hint="Only used on the event day.">
                        <Input leading={<Call size={18} />} placeholder="024 000 0000" inputMode="tel" autoComplete="tel" value={emergencyPhone} onChange={(e) => { markDirty(); setEmergencyPhone(e.target.value); }} />
                      </Field>
                    </div>
                  </div>
                </div>
              )}

              {current.id === 'tickets' && (
                <div className="mt-6 space-y-6">
                  <div className="overflow-hidden rounded-base border border-border">
                    {(event?.ticketTypes ?? []).map((tier) => {
                      const selected = ticket?.name === tier.name;
                      return (
                        <button key={tier.name} type="button" onClick={() => { markDirty(); setTierName(tier.name); }} aria-pressed={selected}
                          className={`flex w-full items-center justify-between gap-3 border-b border-border px-4 py-4 text-left transition-colors duration-200 last:border-b-0 ${selected ? 'bg-primary-6' : 'hover:bg-neutralbg'}`}>
                          <span className="min-w-0">
                            <span className="flex items-center gap-2">
                              <span className="truncate text-body font-bold text-textprimary">{tier.name}</span>
                              {tier.hasEarlyBird && <span className="rounded-pill bg-warningbg px-2 py-0.5 text-[11px] font-bold text-warning">Early-bird</span>}
                            </span>
                            <span className="mt-0.5 block text-caption text-textmuted">{tier.effectivePrice > 0 ? formatCurrency(tier.effectivePrice) : 'Free'}</span>
                          </span>
                          <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${selected ? 'border-primary' : 'border-border'}`}>
                            {selected && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
                          </span>
                        </button>
                      );
                    })}
                    {(event?.ticketTypes ?? []).length === 0 && <p className="px-4 py-4 text-body text-textmuted">Free</p>}
                  </div>

                  {!isFree && (
                    <div>
                      <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-textmuted">Discount code</p>
                      {appliedDiscount ? (
                        <div className="flex items-center justify-between gap-3 rounded-md bg-successbg px-3 py-2">
                          <span className="inline-flex min-w-0 items-center gap-1.5 text-body font-semibold text-textprimary">
                            <TickCircle size={16} className="shrink-0 text-success" />
                            <span className="truncate">{appliedDiscount.code}{appliedDiscount.percentOff > 0 ? ` (-${appliedDiscount.percentOff}%)` : ''}</span>
                          </span>
                          <button type="button" onClick={removeDiscount} className="shrink-0 text-caption font-bold text-primary transition-opacity duration-200 hover:opacity-80">Remove</button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2">
                            <Input placeholder="Discount code" aria-label="Discount code" className="h-11" value={discountCode} invalid={discountError != null} onChange={(e) => setDiscountCode(e.target.value)} />
                            <Button size="sm" variant="secondary" loading={discountLoading} onClick={() => void validateDiscount()}>Apply</Button>
                          </div>
                          {discountError && <p className="mt-1.5 text-caption text-danger">{discountError}</p>}
                        </>
                      )}
                    </div>
                  )}

                  {ticket && (
                    <div className="rounded-base border border-border bg-neutralbg/30 px-4 py-3">
                      <div className="flex items-baseline justify-between gap-3 py-1.5">
                        <span className="min-w-0 truncate text-body text-textmuted">{ticket.name}</span>
                        <span className="shrink-0 text-body font-semibold text-textprimary">{formatCurrency(originalPrice)}</span>
                      </div>
                      {appliedDiscount && originalPrice - discountedPrice > 0 && (
                        <div className="flex items-baseline justify-between gap-3 py-1.5">
                          <span className="min-w-0 truncate text-body text-textmuted">Discount</span>
                          <span className="shrink-0 text-body font-semibold text-success">- {formatCurrency(originalPrice - discountedPrice)}</span>
                        </div>
                      )}
                      <div className="mt-1 border-t border-border pt-2">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate text-subtitle font-extrabold text-textprimary">Total</span>
                          <span className="shrink-0 text-subtitle font-extrabold text-textprimary">{formatCurrency(discountedPrice)}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {current.id === 'review' && (
                <div className="mt-6 space-y-5">
                  <div className="rounded-base border border-border p-4">
                    <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-textmuted">Attendee</p>
                    <dl className="mt-3 space-y-2 text-body">
                      <div className="flex justify-between gap-4"><dt className="text-textmuted">Name</dt><dd className="font-semibold text-textprimary text-right">{fullName || 'Not provided'}</dd></div>
                      <div className="flex justify-between gap-4"><dt className="text-textmuted">Phone</dt><dd className="font-semibold text-textprimary text-right">{phone || 'Not provided'}</dd></div>
                      {gender && <div className="flex justify-between gap-4"><dt className="text-textmuted">Gender</dt><dd className="font-semibold text-textprimary text-right">{gender}</dd></div>}
                      {dietary && <div className="flex justify-between gap-4"><dt className="text-textmuted">Dietary</dt><dd className="font-semibold text-textprimary text-right">{dietary}</dd></div>}
                    </dl>
                  </div>
                  <div className="rounded-base border border-border p-4">
                    <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-textmuted">Visit details</p>
                    <dl className="mt-3 space-y-2 text-body">
                      <div className="flex justify-between gap-4"><dt className="text-textmuted">Guests</dt><dd className="font-semibold text-textprimary text-right">{guestCount}</dd></div>
                      <div className="flex justify-between gap-4"><dt className="text-textmuted">{relationship.label}</dt><dd className="font-semibold text-textprimary text-right">{attendeeType || 'Not selected'}</dd></div>
                      {organization && <div className="flex justify-between gap-4"><dt className="text-textmuted">{category === 'corporate' ? 'Company' : 'Group / table'}</dt><dd className="font-semibold text-textprimary text-right">{organization}</dd></div>}
                      {jobTitle && <div className="flex justify-between gap-4"><dt className="text-textmuted">Job title</dt><dd className="font-semibold text-textprimary text-right">{jobTitle}</dd></div>}
                      {emergencyContact && <div className="flex justify-between gap-4"><dt className="text-textmuted">Emergency contact</dt><dd className="font-semibold text-textprimary text-right">{emergencyContact}{emergencyPhone ? ` (${emergencyPhone})` : ''}</dd></div>}
                    </dl>
                  </div>
                  <div className="rounded-base border border-border p-4">
                    <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-textmuted">Ticket</p>
                    <dl className="mt-3 space-y-2 text-body">
                      <div className="flex justify-between gap-4"><dt className="text-textmuted">Ticket</dt><dd className="font-semibold text-textprimary text-right">{ticket?.name ?? 'Not selected'}</dd></div>
                      <div className="flex justify-between gap-4"><dt className="text-textmuted">Quantity</dt><dd className="font-semibold text-textprimary text-right">1</dd></div>
                      <div className="flex justify-between gap-4"><dt className="text-textmuted">Total</dt><dd className="font-extrabold text-textprimary text-right">{formatCurrency(discountedPrice)}</dd></div>
                    </dl>
                  </div>
                  <p className="text-caption text-textmuted">By continuing, you confirm your registration details are correct. Payment and ticket availability are confirmed by the booking service.</p>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-4 tablet:px-6">
            <button type="button" onClick={goBack} className="inline-flex h-11 items-center gap-2 rounded-base px-3 text-button font-semibold text-textmuted transition-colors duration-150 hover:bg-primary-6 hover:text-textprimary">
              <ArrowLeft2 size={18} />
              {stepIndex === 0 ? 'Back' : 'Previous'}
            </button>

            {current.id !== 'review' ? (
              <button type="button" onClick={goNext} className="inline-flex h-11 items-center gap-2 rounded-base bg-primary px-5 text-button font-bold text-white transition-[background-color,transform] duration-150 hover:bg-primarystrong active:scale-[0.985]">
                Next
                <ArrowRight2 size={18} />
              </button>
            ) : (
              <Button type="submit" size="lg" loading={submitting} disabled={submitting}>
                {ctaLabel}
              </Button>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}
