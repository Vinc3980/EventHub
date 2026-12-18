import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Add, Buildings, Call, Camera, Calendar1, CloseCircle, Flash, Import, Location, Map1, Play, SearchNormal, TickCircle, Timer } from 'iconsax-react';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { useServiceLive } from '../../components/OrgKit';
import { db } from '../../db/db';
import { assetUrl } from '../../lib/asset';
import { CATEGORIES } from '../../lib/constants';
import {
  MAX_COVER_IMAGE_BYTES,
  MAX_COVER_VIDEO_BYTES,
  MediaSizeError,
  mediaKindOf,
  readFileAsDataUrl,
} from '../../lib/media';
import { Event, EventCentre, EventScheduleItem, EventTicket, type EventCategory, type EventStatus, type TicketThemeCustomization } from '../../models';
import { AuthService, EventCentreService, EventService, eventScheduleService } from '../../services';
import { TicketCard, sampleTicketProps } from '../../components/tickets/TicketCard';
import {
  CATEGORY_THEME_NOTES,
  FUNERAL_PATTERNS,
  TICKET_LAYOUT_OPTIONS,
  TICKET_PATTERN_OPTIONS,
  presetsForCategory,
  resolveTicketTheme,
} from '../../lib/ticketThemes';
import {
  Button,
  ConfirmDialog,
  CoverMedia,
  Field,
  Input,
  Select,
  Sheet,
  Skeleton,
  TextActionButton,
  Textarea,
} from '../../components/ui';

const eventService = new EventService();
const authService = new AuthService();
const eventCentreService = new EventCentreService();

const DAY_MS = 24 * 60 * 60 * 1000;
const COVERS = [
  { name: 'wedding', label: 'Wedding', src: '/seed/images/wedding-couple-lakeside.webp' },
  { name: 'funeral', label: 'Funeral', src: '/seed/images/funeral-candles.webp' },
  { name: 'corporate', label: 'Corporate', src: '/seed/images/corporate-conference-audience.webp' },
  { name: 'social', label: 'Social', src: '/seed/images/social-party-group.webp' },
  { name: 'celebration', label: 'Celebration', src: '/seed/images/wedding-banquet-hall.webp' },
  { name: 'fallback', label: 'Fallback', src: '/seed/images/social-birthday-party.webp' },
];
const MAX_GALLERY_ITEMS = 12;
const CUSTOM_PROGRAMME = '__custom_programme__';

const PROGRAMMES: Record<string, string[]> = {
  wedding: ['Wedding Reception', 'Engagement', 'Traditional Marriage', 'White Wedding', 'Naming Ceremony', 'Anniversary'],
  funeral: ['Funeral Service', 'Burial Service', 'Memorial Service', 'Wake Keeping', 'Thanksgiving Service', 'One Week Observation', 'Final Funeral Rites'],
  corporate: ['Conference', 'Seminar', 'Workshop', 'Product Launch', 'Annual General Meeting', 'Networking Event', 'Training', 'Award Ceremony'],
  social: ['Birthday Party', 'Party', 'Reunion', 'Festival', 'Fundraiser', 'Meetup'],
  concert: ['Concert', 'Live Music Night', 'Music Festival', 'Album Launch', 'Listening Session', 'Tour'],
  sports: ['Match', 'Tournament', 'Fitness Challenge', 'Fun Run', 'Sports Gala', 'Training Camp'],
  religious: ['Church Service', 'Convention', 'Crusade', 'Retreat', 'Thanksgiving Service', 'Bible Study'],
  other: ['Gathering', 'Workshop', 'Community Event', 'Showcase', 'Meetup'],
};

interface TierRow {
  key: string;
  name: string;
  price: string;
  capacity: string;
  earlyPrice: string;
  earlyUntil: string;
  maxPerBooking: string;
}

interface AgendaRow {
  key: string;
  title: string;
  time: string;
  location: string;
}

function emptyTier(key: string): TierRow {
  return { key, name: '', price: '', capacity: '', earlyPrice: '', earlyUntil: '', maxPerBooking: '' };
}

function emptyAgenda(key: string): AgendaRow {
  return { key, title: '', time: '', location: '' };
}

function capitalize(value: string): string {
  return value.length === 0 ? value : value[0].toUpperCase() + value.slice(1);
}

function dateLabel(value: Date): string {
  return `${value.getDate()}/${value.getMonth() + 1}/${value.getFullYear()}`;
}

function rowKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
}

function isValidGhanaPhone(value: string): boolean {
  const v = value.trim();
  if (/^0\d{9}$/.test(v)) return true; // local Ghana
  if (/^\+233\d{9}$/.test(v)) return true; // Ghana intl
  if (/^\+[1-9]\d{7,14}$/.test(v)) return true; // general intl E.164-ish
  return false;
}

function isValidGhanaCard(value: string): boolean {
  return /^GHA-\d{9}-\d$/i.test(value.trim());
}

function isValidDigitalAddress(value: string): boolean {
  return /^[A-Z]{2}-\d{3,4}-\d{3,4}$/i.test(value.trim());
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-surface p-5 shadow-card">
      <div className="mb-4">
        <h2 className="text-subtitle text-textprimary">{title}</h2>
        {hint && <p className="mt-1 text-caption text-textmuted">{hint}</p>}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export default function CreateEventScreen() {
  const { id } = useParams<{ id?: string }>();
  const isEditing = Boolean(id);
  const { uid } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const composerReturn = searchParams.get('returnTo') === 'composer';

  const [initial, setInitial] = useState<Event | null>(null);
  const [loaded, setLoaded] = useState(!isEditing);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [category, setCategory] = useState('');
  const [programme, setProgramme] = useState('');
  const [customProgramme, setCustomProgramme] = useState('');
  const [venue, setVenue] = useState('');
  const [venueAddress, setVenueAddress] = useState('');
  const [eventCentreId, setEventCentreId] = useState('');
  const [centreQuery, setCentreQuery] = useState('');
  const [showCentreList, setShowCentreList] = useState(false);
  const [lat, setLat] = useState(0);
  const [lng, setLng] = useState(0);
  const [cover, setCover] = useState('');
  const [gallery, setGallery] = useState<Array<{ url: string; isVideo: boolean }>>([]);
  const [tiers, setTiers] = useState<TierRow[]>([emptyTier(rowKey('tier'))]);
  const [maxTicketsPerBooking, setMaxTicketsPerBooking] = useState('');
  const [ticketTheme, setTicketTheme] = useState<TicketThemeCustomization>({});
  const [agenda, setAgenda] = useState<AgendaRow[]>([]);

  // Organizer contact / verification (persisted on user profile)
  const [organizerPhone, setOrganizerPhone] = useState('');
  const [residentialAddress, setResidentialAddress] = useState('');
  const [ghanaCardNumber, setGhanaCardNumber] = useState('');
  const [digitalAddress, setDigitalAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [profileLoaded, setProfileLoaded] = useState(false);

  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [coverOpen, setCoverOpen] = useState(false);
  const coverFileRef = useRef<HTMLInputElement>(null);
  const galleryFileRef = useRef<HTMLInputElement>(null);
  const bgThemeFileRef = useRef<HTMLInputElement>(null);
  const eventLogoFileRef = useRef<HTMLInputElement>(null);
  const organizerLogoFileRef = useRef<HTMLInputElement>(null);
  const [placeOpen, setPlaceOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [placeDraft, setPlaceDraft] = useState<{ lat: number; lng: number } | null>(null);
  const centreWrapRef = useRef<HTMLDivElement>(null);

  const schedule = useServiceLive(
    eventScheduleService.scheduleForEvent(id ?? ''),
    [id],
    [db.eventSchedules],
  );
  const scheduleLoaded = useRef(false);

  const centres = useServiceLive(eventCentreService.listActive(), [], [db.eventCentres]);

  useEffect(() => {
    if (!uid) return;
    let alive = true;
    void authService.fetchUserProfile(uid).then((profile) => {
      if (!alive || !profile) return;
      const phone = String(profile.phone ?? '');
      const res = String(profile.residentialAddress ?? '');
      const gh = String(profile.ghanaCardNumber ?? '');
      const da = String(profile.digitalAddress ?? '');
      const lm = String(profile.landmark ?? '');
      setOrganizerPhone((prev) => prev || phone);
      setResidentialAddress((prev) => prev || res);
      setGhanaCardNumber((prev) => prev || gh);
      setDigitalAddress((prev) => prev || da);
      setLandmark((prev) => prev || lm);
      setProfileLoaded(true);
    });
    return () => { alive = false; };
  }, [uid]);

  useEffect(() => {
    if (isEditing) return;
    const preset = (searchParams.get('category') ?? '').toLowerCase();
    if (CATEGORIES.includes(preset as (typeof CATEGORIES)[number])) {
      setCategory(preset);
    }
  }, [isEditing, searchParams]);

  useEffect(() => {
    if (!id) return undefined;
    let alive = true;
    void eventService.getEvent(id).then((ev) => {
      if (!alive || !ev) return;
      setInitial(ev);
      setTitle(ev.title);
      setDescription(ev.description);
      setDate(`${ev.date.getFullYear()}-${String(ev.date.getMonth() + 1).padStart(2, '0')}-${String(ev.date.getDate()).padStart(2, '0')}`);
      setCategory(ev.category);
      // programme
      const known = (PROGRAMMES[ev.category] ?? []);
      if (ev.programme && known.includes(ev.programme)) {
        setProgramme(ev.programme);
      } else if (ev.programme) {
        setProgramme(CUSTOM_PROGRAMME);
        setCustomProgramme(ev.programme);
      }
      setVenue(ev.venue);
      setVenueAddress(ev.venueAddress ?? '');
      setEventCentreId(ev.eventCentreId ?? '');
      setCentreQuery(ev.eventCentreId ? '' : '');
      setLat(ev.lat);
      setLng(ev.lng);
      setCover(ev.coverImageUrl);
      setGallery(ev.mediaUrls.filter((url) => url !== ev.coverImageUrl && url !== '').slice(0, MAX_GALLERY_ITEMS).map((url) => ({ url, isVideo: Event.isVideo(url) })));
      setTicketTheme(ev.ticketTheme ?? {});
      setMaxTicketsPerBooking(
        ev.maxTicketsPerBooking != null && ev.maxTicketsPerBooking > 0
          ? String(ev.maxTicketsPerBooking)
          : '',
      );
      if (ev.ticketTypes.length > 0) {
        setTiers(ev.ticketTypes.map((t) => ({
          key: rowKey('tier'),
          name: t.name,
          price: t.price > 0 ? t.price.toFixed(2) : '',
          capacity: t.capacity > 0 ? String(t.capacity) : '',
          earlyPrice: t.earlyBirdPrice != null && t.earlyBirdPrice > 0 ? t.earlyBirdPrice.toFixed(2) : '',
          earlyUntil: t.earlyBirdUntil ? t.earlyBirdUntil.slice(0, 10) : '',
          maxPerBooking: t.maxPerBooking != null && t.maxPerBooking > 0 ? String(t.maxPerBooking) : '',
        })));
      }
      setLoaded(true);
    });
    return () => { alive = false; };
  }, [id]);

  useEffect(() => {
    const items = schedule.data;
    if (scheduleLoaded.current || !id || !items || items.length === 0) return;
    scheduleLoaded.current = true;
    setAgenda(items.map((item) => ({ key: rowKey('agenda'), title: item.title, time: item.time, location: item.details })));
  }, [schedule, id]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!centreWrapRef.current?.contains(e.target as Node)) setShowCentreList(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const programmeOptions = useMemo(() => PROGRAMMES[category] ?? [], [category]);
  const selectedProgrammeValue = programme === CUSTOM_PROGRAMME ? customProgramme.trim() : programme;

  const filteredCentres = useMemo(() => {
    const all = (centres.data ?? []) as EventCentre[];
    const q = centreQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter((c) => [c.name, c.city, c.region, c.address].some((v) => v.toLowerCase().includes(q)));
  }, [centres.data, centreQuery]);

  const selectedCentre = useMemo(() => (centres.data ?? []).find((c) => c.id === eventCentreId) ?? null, [centres.data, eventCentreId]);

  const dirty =
    title.trim().length > 0 || description.trim().length > 0 || venue.trim().length > 0 || category.length > 0 || date.length > 0 ||
    cover.length > 0 || agenda.some((row) => row.title.trim().length > 0) || programme.length > 0 || venueAddress.trim().length > 0 ||
    organizerPhone.trim().length > 0 || residentialAddress.trim().length > 0 || Object.keys(ticketTheme).length > 0 || maxTicketsPerBooking.trim().length > 0;

  function setFieldError(key: string, value: string | null) {
    setErrors((prev) => ({ ...prev, [key]: value }));
  }

  function updateTier(index: number, patch: Partial<TierRow>): void {
    setTiers((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }
  function updateAgenda(index: number, patch: Partial<AgendaRow>): void {
    setAgenda((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function ticketsFromTiers(): EventTicket[] {
    const out: EventTicket[] = [];
    for (const row of tiers) {
      const hasContent = row.name.trim().length > 0 || row.price.trim().length > 0 || row.capacity.trim().length > 0;
      if (!hasContent) continue;
      const price = Number(row.price) || 0;
      const early = Number(row.earlyPrice) || 0;
      const maxPerBooking = Math.floor(Number(row.maxPerBooking) || 0);
      out.push(new EventTicket({
        name: row.name.trim().length > 0 ? row.name.trim() : 'General',
        price,
        capacity: Number(row.capacity) || 0,
        earlyBirdPrice: early > 0 && early < price ? early : undefined,
        earlyBirdUntil: early > 0 && early < price && row.earlyUntil ? new Date(`${row.earlyUntil}T00:00:00`).toISOString() : undefined,
        maxPerBooking: maxPerBooking > 0 ? maxPerBooking : undefined,
      }));
    }
    return out;
  }

  function buildEvent(status: EventStatus): Event {
    const when = date ? new Date(`${date}T12:00:00`) : new Date(Date.now() + 7 * DAY_MS);
    return new Event({
      id: id ?? '',
      ownerId: initial?.ownerId ?? uid ?? '',
      title: title.trim(),
      category: (category.length > 0 ? category : 'social') as EventCategory,
      programme: selectedProgrammeValue,
      date: when,
      venue: venue.trim(),
      venueAddress: venueAddress.trim(),
      eventCentreId,
      lat,
      lng,
      description: description.trim(),
      ticketTypes: ticketsFromTiers(),
      status,
      coverImageUrl: cover,
      mediaUrls: [...new Set(gallery.map((item) => item.url))].filter((url) => url !== cover),
      thankYouMessage: initial?.thankYouMessage ?? '',
      featured: initial?.featured ?? false,
      featuredUntil: initial?.featuredUntil,
      collaboratorIds: initial?.collaboratorIds ?? [],
      ticketTheme,
      maxTicketsPerBooking: Number(maxTicketsPerBooking) > 0 ? Math.floor(Number(maxTicketsPerBooking)) : undefined,
    });
  }

  function updateTheme(patch: Partial<TicketThemeCustomization>): void {
    setTicketTheme((prev) => ({ ...prev, ...patch }));
  }

  async function pickThemeAsset(
    kind: 'backgroundImageUrl' | 'eventLogoUrl' | 'organizerLogoUrl',
    file: File | undefined,
    input: HTMLInputElement | null,
  ): Promise<void> {
    if (input) input.value = '';
    if (!file) return;
    if (mediaKindOf(file) !== 'image') {
      toast('Choose an image file for the ticket design.', 'error');
      return;
    }
    try {
      const url = await readFileAsDataUrl(file, MAX_COVER_IMAGE_BYTES);
      updateTheme({ [kind]: url });
    } catch (err) {
      if (err instanceof MediaSizeError) toast('That image is too large — keep it under 3 MB.', 'error');
      else toast('Could not read that file.', 'error');
    }
  }

  async function saveAgendaItems(eventId: string): Promise<void> {
    if (agenda.length === 0 && (schedule.data ?? []).length === 0) return;
    for (const old of schedule.data ?? []) {
      await eventScheduleService.deleteScheduleItem(old.id);
    }
    for (let i = 0; i < agenda.length; i++) {
      const row = agenda[i];
      if (row.title.trim().length === 0) continue;
      const item = new EventScheduleItem({ id: '', eventId, dayLabel: 'Day 1', dayNumber: 1, time: row.time, title: row.title.trim(), order: i });
      item.details = row.location.trim();
      await eventScheduleService.addScheduleItem(item);
    }
    scheduleLoaded.current = true;
  }

  async function persistOrganizerInfo(): Promise<boolean> {
    const phoneErr = !organizerPhone.trim() ? 'Telephone number is required.' : (!isValidGhanaPhone(organizerPhone) ? 'Enter a valid Ghana number (e.g. 0241234567 or +233241234567) or international number.' : null);
    const addrErr = !residentialAddress.trim() ? 'Residential address / house number is required.' : null;
    const ghErr = ghanaCardNumber.trim() && !isValidGhanaCard(ghanaCardNumber) ? 'Ghana Card must match GHA-XXXXXXXXX-X.' : null;
    const daErr = digitalAddress.trim() && !isValidDigitalAddress(digitalAddress) ? 'Digital address must match a format like GA-183-8164.' : null;
    setFieldError('organizerPhone', phoneErr);
    setFieldError('residentialAddress', addrErr);
    setFieldError('ghanaCardNumber', ghErr);
    setFieldError('digitalAddress', daErr);
    if (phoneErr || addrErr || ghErr || daErr) return false;
    if (!uid) return true;
    await authService.updateProfile({
      uid,
      phone: organizerPhone.trim(),
      residentialAddress: residentialAddress.trim(),
      ghanaCardNumber: ghanaCardNumber.trim(),
      digitalAddress: digitalAddress.trim().toUpperCase(),
      landmark: landmark.trim(),
    });
    return true;
  }

  function validate(): boolean {
    const next: Record<string, string | null> = {};
    next.title = title.trim().length === 0 ? 'Enter a title.' : null;
    next.category = category.length === 0 ? 'Select a category.' : null;
    next.venue = venue.trim().length === 0 ? 'Enter a venue or select an event centre.' : null;
    if (programme === CUSTOM_PROGRAMME && !customProgramme.trim()) next.customProgramme = 'Enter the programme name.';
    // organizer info
    next.organizerPhone = !organizerPhone.trim() ? 'Telephone number is required.' : (!isValidGhanaPhone(organizerPhone) ? 'Enter a valid Ghana number (e.g. 0241234567 or +233241234567) or international number.' : null);
    next.residentialAddress = !residentialAddress.trim() ? 'Residential address / house number is required.' : null;
    next.ghanaCardNumber = ghanaCardNumber.trim() && !isValidGhanaCard(ghanaCardNumber) ? 'Ghana Card must match GHA-XXXXXXXXX-X.' : null;
    next.digitalAddress = digitalAddress.trim() && !isValidDigitalAddress(digitalAddress) ? 'Digital address must match a format like GA-183-8164.' : null;
    setErrors(next);
    if (Object.values(next).some(Boolean)) return false;
    if (date.length === 0) { toast('Choose an event date.'); return false; }
    const hasTier = tiers.some((row) => row.name.trim().length > 0 || row.price.trim().length > 0 || row.capacity.trim().length > 0);
    if (!hasTier) { toast('Add at least one ticket tier.'); return false; }
    return true;
  }

  async function saveDraft(): Promise<void> {
    if (title.trim().length === 0) {
      toast('Enter a title to save draft.');
      setFieldError('title', 'Enter a title.');
      return;
    }
    // Validate organizer info format when provided; require it fully on submission.
    const phoneErr = organizerPhone.trim() && !isValidGhanaPhone(organizerPhone) ? 'Enter a valid Ghana number (e.g. 0241234567 or +233241234567) or international number.' : null;
    const ghErr = ghanaCardNumber.trim() && !isValidGhanaCard(ghanaCardNumber) ? 'Ghana Card must match GHA-XXXXXXXXX-X.' : null;
    const daErr = digitalAddress.trim() && !isValidDigitalAddress(digitalAddress) ? 'Digital address must match a format like GA-183-8164.' : null;
    setFieldError('organizerPhone', phoneErr);
    setFieldError('ghanaCardNumber', ghErr);
    setFieldError('digitalAddress', daErr);
    if (phoneErr || ghErr || daErr) { toast('Fix the highlighted organizer information.'); return; }
    if (uid && (organizerPhone.trim() || residentialAddress.trim() || ghanaCardNumber.trim() || digitalAddress.trim() || landmark.trim())) {
      await authService.updateProfile({
        uid,
        phone: organizerPhone.trim(),
        residentialAddress: residentialAddress.trim(),
        ghanaCardNumber: ghanaCardNumber.trim(),
        digitalAddress: digitalAddress.trim().toUpperCase(),
        landmark: landmark.trim(),
      });
    }
    setSavingDraft(true);
    try {
      const eventId = await eventService.saveDraft(buildEvent('draft'));
      await saveAgendaItems(eventId);
      toast('Draft saved.');
      if (composerReturn) {
        sessionStorage.setItem('eventhub.composer.createdEventId', eventId);
        navigate(`/home?compose=1&createdEventId=${encodeURIComponent(eventId)}`);
      } else {
        navigate('/organizer/events');
      }
    } catch (err) {
      toast(`Could not save draft: ${String(err)}`, 'error');
    } finally {
      setSavingDraft(false);
    }
  }

  async function submit(): Promise<void> {
    if (!validate()) return;
    const ok = await persistOrganizerInfo();
    if (!ok) return;
    setSaving(true);
    try {
      if (isEditing && id) {
        if (initial?.status === 'draft') {
          await eventService.updateEvent(buildEvent('pending_review'));
          await saveAgendaItems(id);
          toast('Submitted for review.');
        } else {
          await eventService.updateEvent(buildEvent(initial?.status ?? 'published'));
          await saveAgendaItems(id);
          toast('Event updated.');
        }
        navigate(`/organizer/events/${id}`);
      } else {
        const eventId = await eventService.createEvent(buildEvent('pending_review'));
        await eventService.submitForReview(eventId);
        await saveAgendaItems(eventId);
        if (composerReturn) {
          sessionStorage.setItem('eventhub.composer.createdEventId', eventId);
          navigate('/home?compose=1&createdEventId=' + encodeURIComponent(eventId));
        } else {
        navigate(`/organizer/events/${eventId}/guests`);
        }
      }
    } catch (err) {
      toast(`Could not save: ${String(err)}`, 'error');
      setSaving(false);
    }
  }

  async function pickCover(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const kind = mediaKindOf(file);
    if (!kind) { toast('Choose an image or a video file.', 'error'); return; }
    try {
      const url = await readFileAsDataUrl(file, kind === 'video' ? MAX_COVER_VIDEO_BYTES : MAX_COVER_IMAGE_BYTES);
      setCover(url);
      setCoverOpen(false);
    } catch (err) {
      if (err instanceof MediaSizeError) toast(kind === 'video' ? 'That video is too large â€” keep it under 20 MB.' : 'That image is too large â€” keep it under 3 MB.', 'error');
      else toast('Could not read that file.', 'error');
    }
  }

  async function pickGallery(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    const added: Array<{ url: string; isVideo: boolean }> = [];
    for (const file of files) {
      const kind = mediaKindOf(file);
      if (!kind) { toast('Choose an image or a video file.', 'error'); continue; }
      try {
        const url = await readFileAsDataUrl(file, kind === 'video' ? MAX_COVER_VIDEO_BYTES : MAX_COVER_IMAGE_BYTES);
        added.push({ url, isVideo: kind === 'video' });
      } catch (err) {
        if (err instanceof MediaSizeError) toast(kind === 'video' ? 'That video is too large â€” keep it under 20 MB.' : 'That image is too large â€” keep it under 3 MB.', 'error');
        else toast('Could not read that file.', 'error');
      }
    }
    if (added.length === 0) return;
    const room = Math.max(MAX_GALLERY_ITEMS - gallery.length, 0);
    const seen = new Set(gallery.map((item) => item.url));
    const taken: Array<{ url: string; isVideo: boolean }> = [];
    let fresh = 0;
    for (const item of added) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      fresh += 1;
      if (taken.length < room) taken.push(item);
    }
    if (fresh > room) toast(`You can add up to ${MAX_GALLERY_ITEMS} items.`, 'error');
    if (taken.length > 0) setGallery((rows) => [...rows, ...taken]);
  }

  function requestClose(): void {
    if (dirty) setDiscardOpen(true);
    else navigate('/organizer/events');
  }

  function selectCentre(centre: EventCentre) {
    setEventCentreId(centre.id);
    setVenue(centre.name);
    setVenueAddress(centre.address || [centre.city, centre.region].filter(Boolean).join(', '));
    if (typeof centre.lat === 'number' && typeof centre.lng === 'number') { setLat(centre.lat); setLng(centre.lng); }
    setCentreQuery('');
    setShowCentreList(false);
    setFieldError('venue', null);
  }

  function clearCentreSelection() {
    setEventCentreId('');
    setCentreQuery('');
  }

  if (!loaded) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading event">
        <Skeleton className="h-52 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const previewEvent = buildEvent('draft');
  if (!previewEvent.title) previewEvent.title = 'Your event title';
  if (!previewEvent.venue) previewEvent.venue = 'Venue to be confirmed';
  const themeCategory: EventCategory = (category.length > 0 ? category : 'other') as EventCategory;
  const resolvedTheme = resolveTicketTheme(themeCategory, ticketTheme);
  const themePresets = presetsForCategory(themeCategory);
  const patternOptions =
    themeCategory === 'funeral'
      ? TICKET_PATTERN_OPTIONS.filter((option) => FUNERAL_PATTERNS.includes(option.id))
      : TICKET_PATTERN_OPTIONS;
  const themeAssets: {
    kind: 'backgroundImageUrl' | 'eventLogoUrl' | 'organizerLogoUrl';
    label: string;
    hint: string;
    inputRef: { current: HTMLInputElement | null };
  }[] = [
    {
      kind: 'backgroundImageUrl',
      label: 'Background image',
      hint: 'Optional. Dimmed behind ticket details so text stays readable.',
      inputRef: bgThemeFileRef,
    },
    {
      kind: 'eventLogoUrl',
      label: 'Event logo',
      hint: 'Optional. Shown in the ticket header.',
      inputRef: eventLogoFileRef,
    },
    {
      kind: 'organizerLogoUrl',
      label: 'Organizer logo',
      hint: 'Optional. Shown beside your event logo.',
      inputRef: organizerLogoFileRef,
    },
  ];

  return (
    <div className="space-y-6 animate-fadeup">
      <div className="flex items-center justify-between gap-3">
        <TextActionButton onClick={requestClose}>Cancel</TextActionButton>
        <TextActionButton onClick={() => setPreviewOpen(true)}>Preview</TextActionButton>
      </div>

      <Section title="Event information" hint="Give your event a clear name and description.">
        <Field label="Event title" required error={errors.title ?? null}>
          <Input value={title} onChange={(e) => { setTitle(e.target.value); if (errors.title) setFieldError('title', null); }} invalid={Boolean(errors.title)} placeholder="Give your event a name" autoComplete="off" />
        </Field>
        <Field label="Description" hint="What is this event about?">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
        </Field>
      </Section>

      <Section title="Category and programme" hint="Choose the event type and the programme format.">
        <div className="grid grid-cols-1 gap-4 tablet:grid-cols-2">
          <Field label="Event category" required error={errors.category ?? null}>
            <Select value={category} invalid={Boolean(errors.category)} onChange={(e) => { setCategory(e.target.value); setProgramme(''); setCustomProgramme(''); setTicketTheme({}); if (errors.category) setFieldError('category', null); }}>
              <option value="">Select a category</option>
              {CATEGORIES.map((value) => <option key={value} value={value}>{capitalize(value)}</option>)}
            </Select>
          </Field>
          <Field label="Event programme" hint="Select the programme/format for this event.">
            <Select value={programme} onChange={(e) => { setProgramme(e.target.value); if (e.target.value !== CUSTOM_PROGRAMME) setCustomProgramme(''); }}>
              <option value="">Select a programme (optional)</option>
              {programmeOptions.map((p) => <option key={p} value={p}>{p}</option>)}
              <option value={CUSTOM_PROGRAMME}>Other (custom programme)</option>
            </Select>
          </Field>
        </div>
        {programme === CUSTOM_PROGRAMME && (
          <Field label="Custom programme name" required error={errors.customProgramme ?? null}>
            <Input value={customProgramme} onChange={(e) => { setCustomProgramme(e.target.value); if (errors.customProgramme) setFieldError('customProgramme', null); }} placeholder="Enter programme name" />
          </Field>
        )}
      </Section>

      <Section title="Date and time" hint="Set when the event will take place.">
        <Field label="Date" hint={date ? undefined : 'Pick a date'} required>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} leading={<Calendar1 size={18} />} />
        </Field>
      </Section>

      <Section title="Event centre and location" hint="Select an event centre from the directory or enter a custom venue.">
        <div ref={centreWrapRef} className="relative">
          <Field label="Find event centre" hint="Search the event centre directory (admin-manageable).">
            <Input value={centreQuery} onChange={(e) => { setCentreQuery(e.target.value); setShowCentreList(true); }} onFocus={() => setShowCentreList(true)} placeholder="Search by name, city, or region" leading={<SearchNormal size={18} />} />
          </Field>
          {showCentreList && (
            <div className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-base border border-border bg-surface shadow-popover">
              {filteredCentres.length === 0 ? (
                <div className="px-4 py-3 text-caption text-textmuted">
                  {(centres.data ?? []).length === 0 ? 'No event centres in the directory yet. Use a custom venue below.' : 'No matching event centre. Use a custom venue below.'}
                </div>
              ) : (
                filteredCentres.map((c) => (
                  <button key={c.id} type="button" onClick={() => selectCentre(c)} className="flex w-full items-start gap-3 border-b border-border px-4 py-3 text-left last:border-b-0 hover:bg-primary-6">
                    <Buildings size={18} className="mt-0.5 shrink-0 text-primary" />
                    <span className="min-w-0">
                      <span className="block truncate text-body font-semibold text-textprimary">{c.name}</span>
                      <span className="block truncate text-caption text-textmuted">{[c.address, c.city, c.region].filter(Boolean).join(', ') || 'No address details'}</span>
                    </span>
                  </button>
                ))
              )}
              <button type="button" onClick={() => { clearCentreSelection(); setShowCentreList(false); }} className="flex w-full items-center gap-2 px-4 py-3 text-left text-body font-semibold text-primary hover:bg-primary-6">
                <Location size={16} />
                Use custom venue
              </button>
            </div>
          )}
        </div>

        {selectedCentre && (
          <div className="flex items-center justify-between gap-3 rounded-md border border-primary/20 bg-primary-6 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-body font-semibold text-textprimary">Selected: {selectedCentre.name}</p>
              <p className="truncate text-caption text-textmuted">{[selectedCentre.address, selectedCentre.city, selectedCentre.region].filter(Boolean).join(', ')}</p>
            </div>
            <button type="button" onClick={clearCentreSelection} className="shrink-0 text-caption font-semibold text-primary hover:underline">Change</button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 tablet:grid-cols-2">
          <Field label="Venue name" required error={errors.venue ?? null}>
            <Input value={venue} onChange={(e) => { setVenue(e.target.value); if (eventCentreId) setEventCentreId(''); if (errors.venue) setFieldError('venue', null); }} invalid={Boolean(errors.venue)} placeholder="Venue or event centre name" />
          </Field>
          <Field label="Venue address / location details">
            <Input value={venueAddress} onChange={(e) => setVenueAddress(e.target.value)} placeholder="Street, town, or address" />
          </Field>
        </div>

        <div className="flex items-center gap-2 rounded-base border border-border bg-surface pr-3 transition-colors duration-200 hover:border-primary">
          <button type="button" onClick={() => { setPlaceDraft({ lat, lng }); setPlaceOpen(true); }} className="flex min-w-0 flex-1 items-center gap-3 py-3.5 pl-4 text-left">
            <Map1 size={18} className="shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block text-section font-bold text-textprimary">Pin on map</span>
              <span className="mt-0.5 block truncate text-caption text-textmuted">{lat === 0 ? 'Tap to set location on map (optional)' : `${lat.toFixed(4)}, ${lng.toFixed(4)}`}</span>
            </span>
          </button>
          {lat !== 0 && (
            <button type="button" aria-label="Clear location" onClick={() => { setLat(0); setLng(0); }} className="shrink-0 text-textmuted transition-colors duration-200 hover:text-danger">
              <CloseCircle size={16} />
            </button>
          )}
        </div>
      </Section>

      <Section title="Cover image and event gallery" hint="Add a cover image and optional photos/videos for the listing.">
        <div>
          <p className="mb-2 text-body font-semibold text-textprimary">Cover image</p>
          <button type="button" onClick={() => setCoverOpen(true)} className="relative flex h-[200px] w-full items-center justify-center overflow-hidden rounded-base border border-border bg-neutralbg transition-colors duration-200 hover:border-primary">
            {cover ? <CoverMedia url={cover} className="h-full w-full object-cover" /> : (
              <span className="flex flex-col items-center gap-2 text-textmuted"><Camera size={30} /><span className="text-body">Tap to add cover image</span></span>
            )}
          </button>
        </div>
        <div>
          <h3 className="text-body font-semibold text-textprimary">Photos &amp; video</h3>
          <p className="mt-1 text-caption text-textmuted">Add a few more photos or a short video so people know what to expect.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {gallery.map((item, index) => (
              <div key={item.url} className="relative">
                {item.isVideo ? (
                  <>
                    <video src={item.url} aria-label={`Video ${index + 1} preview`} muted playsInline preload="metadata" className="h-[104px] w-[104px] rounded-xl border border-border bg-neutralbg object-cover" />
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white"><Play size={16} variant="Bold" /></span></span>
                  </>
                ) : (
                  <img src={item.url} alt="" className="h-[104px] w-[104px] rounded-xl border border-border object-cover" />
                )}
                <button type="button" aria-label={item.isVideo ? `Remove video ${index + 1}` : `Remove photo ${index + 1}`} title={item.isVideo ? 'Remove video' : 'Remove photo'} onClick={() => setGallery((rows) => rows.filter((_, i) => i !== index))} className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-surface text-textmuted shadow-card transition-colors duration-200 hover:text-danger">
                  <CloseCircle size={18} />
                </button>
              </div>
            ))}
            {gallery.length < MAX_GALLERY_ITEMS ? (
              <button type="button" aria-label="Add media" onClick={() => galleryFileRef.current?.click()} className="flex h-[104px] w-[104px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border text-textmuted transition-colors duration-200 hover:border-primary hover:text-primary">
                <Add size={20} /><span className="text-caption font-semibold">Add</span>
              </button>
            ) : (
              <span className="flex h-[104px] items-center text-caption text-textmuted">{MAX_GALLERY_ITEMS}/{MAX_GALLERY_ITEMS} added</span>
            )}
          </div>
          <input ref={galleryFileRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={(event) => void pickGallery(event)} />
        </div>
      </Section>

      <Section title="Ticket configuration" hint="Add at least one ticket tier for this event.">
        <div className="flex items-center justify-between gap-3">
          <p className="text-caption text-textmuted">Set pricing, capacity, and optional early-bird offers.</p>
          <button type="button" onClick={() => setTiers((rows) => [...rows, emptyTier(rowKey('tier'))])} className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-button text-primary transition-opacity duration-200 hover:opacity-80">
            <Add size={16} /> Add tier
          </button>
        </div>
        <Field label="Max tickets per booking" hint="Optional. Caps the total tickets any one booking can buy across all tiers.">
          <Input type="number" min={0} step={1} value={maxTicketsPerBooking} onChange={(e) => setMaxTicketsPerBooking(e.target.value)} placeholder="No limit" />
        </Field>
        <div className="space-y-3">
          {tiers.map((row, index) => (
            <div key={row.key} className="rounded-base border border-border bg-background p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-section text-textmuted">{`Tier ${index + 1}`}</span>
                {tiers.length > 1 && <button type="button" aria-label={`Remove tier ${index + 1}`} onClick={() => setTiers((rows) => rows.filter((_, i) => i !== index))} className="text-textmuted transition-colors duration-200 hover:text-danger"><CloseCircle size={18} /></button>}
              </div>
              <div className="space-y-3">
                <Field label="Ticket name"><Input value={row.name} onChange={(e) => updateTier(index, { name: e.target.value })} placeholder="e.g. General, VIP" /></Field>
                <div className="grid grid-cols-1 gap-3 tablet:grid-cols-3">
                  <Field label="Price (GHS)"><Input type="number" min={0} step="0.01" value={row.price} onChange={(e) => updateTier(index, { price: e.target.value })} leading={<span className="text-caption text-textmuted">GHS</span>} /></Field>
                  <Field label="Capacity" hint="Max"><Input type="number" min={0} value={row.capacity} onChange={(e) => updateTier(index, { capacity: e.target.value })} /></Field>
                  <Field label="Max per booking" hint="Optional"><Input type="number" min={0} step={1} value={row.maxPerBooking} onChange={(e) => updateTier(index, { maxPerBooking: e.target.value })} placeholder="No limit" /></Field>
                </div>
                <div className="rounded-md border border-warningbg bg-warningbg p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-caption font-bold text-warning"><Flash size={14} />Early-bird price</span>
                    {(row.earlyPrice.length > 0 || row.earlyUntil.length > 0) && <button type="button" onClick={() => updateTier(index, { earlyPrice: '', earlyUntil: '' })} className="text-caption font-semibold text-warning transition-opacity duration-200 hover:opacity-80">Clear</button>}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Early price"><Input type="number" min={0} step="0.01" value={row.earlyPrice} onChange={(e) => updateTier(index, { earlyPrice: e.target.value })} leading={<span className="text-caption text-textmuted">GHS</span>} /></Field>
                    <Field label="Until" hint={row.earlyUntil ? undefined : 'Pick date'}><Input type="date" value={row.earlyUntil} onChange={(e) => updateTier(index, { earlyUntil: e.target.value })} /></Field>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Ticket design" hint="Pick a preset, then personalize colours, imagery and layout. Required ticket details stay visible on every design.">
        <p className="rounded-base border border-border bg-neutralbg/50 px-3.5 py-2.5 text-caption text-textmuted">
          <span className="font-semibold text-textprimary">{themeCategory === 'other' ? 'Other' : capitalize(themeCategory)}:</span>{' '}
          {CATEGORY_THEME_NOTES[themeCategory]}
        </p>

        <div>
          <p className="mb-2 text-body font-semibold text-textprimary">Preset</p>
          <div className="grid grid-cols-1 gap-2 tablet:grid-cols-2">
            {themePresets.map((preset) => {
              const active = resolvedTheme.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setTicketTheme((prev) => ({
                      backgroundImageUrl: prev.backgroundImageUrl,
                      eventLogoUrl: prev.eventLogoUrl,
                      organizerLogoUrl: prev.organizerLogoUrl,
                      presetId: preset.id,
                    }))
                  }
                  className={`flex w-full items-center justify-between gap-3 rounded-base border px-3.5 py-3 text-left transition-colors duration-150 ${
                    active ? 'border-primary bg-primary-6' : 'border-border bg-background hover:border-primary'
                  }`}
                >
                  <span className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 flex shrink-0 -space-x-1.5">
                      {[preset.primary, preset.secondary, preset.background, preset.accent].map((swatch) => (
                        <span
                          key={swatch}
                          className="h-5 w-5 rounded-full border border-border"
                          style={{ backgroundColor: swatch }}
                        />
                      ))}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-body font-bold text-textprimary">{preset.name}</span>
                      <span className="block text-caption text-textmuted">
                        {preset.category === 'universal' ? 'Universal' : capitalize(preset.category)} · {preset.description}
                      </span>
                    </span>
                  </span>
                  {active && <TickCircle size={18} className="shrink-0 text-primary" />}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-body font-semibold text-textprimary">Colours</p>
            {(ticketTheme.primaryColor || ticketTheme.secondaryColor || ticketTheme.backgroundColor) && (
              <button
                type="button"
                onClick={() =>
                  setTicketTheme((prev) => ({
                    ...prev,
                    primaryColor: undefined,
                    secondaryColor: undefined,
                    backgroundColor: undefined,
                  }))
                }
                className="text-caption font-semibold text-primary hover:underline"
              >
                Reset to preset colours
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 tablet:grid-cols-3">
            {([
              { key: 'primaryColor', label: 'Primary', value: resolvedTheme.primary },
              { key: 'secondaryColor', label: 'Secondary', value: resolvedTheme.secondary },
              { key: 'backgroundColor', label: 'Background', value: resolvedTheme.background },
            ] as const).map((entry) => (
              <Field key={entry.key} label={entry.label}>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label={`${entry.label} colour`}
                    value={entry.value}
                    onChange={(e) => updateTheme({ [entry.key]: e.target.value.toUpperCase() })}
                    className="h-10 w-12 shrink-0 cursor-pointer rounded border border-border bg-surface p-1"
                  />
                  <span className="text-body font-semibold text-textprimary" data-testid={`ticket-color-${entry.key}`}>
                    {entry.value}
                  </span>
                </div>
              </Field>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 tablet:grid-cols-2">
          <Field label="Background pattern">
            <Select
              value={resolvedTheme.pattern}
              onChange={(e) => updateTheme({ pattern: e.target.value as NonNullable<TicketThemeCustomization['pattern']> })}
            >
              {patternOptions.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </Select>
          </Field>
          <Field label="Layout">
            <Select
              value={resolvedTheme.layout}
              onChange={(e) => updateTheme({ layout: e.target.value as NonNullable<TicketThemeCustomization['layout']> })}
            >
              {TICKET_LAYOUT_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>{option.label} — {option.hint}</option>
              ))}
            </Select>
          </Field>
        </div>
        {themeCategory === 'funeral' && (
          <p className="text-caption text-textmuted">
            Celebratory graphics are disabled for funeral and memorial events.
          </p>
        )}

        <div className="space-y-2">
          {themeAssets.map((asset) => {
            const currentUrl = ticketTheme[asset.kind];
            return (
              <div key={asset.kind} className="flex flex-wrap items-center justify-between gap-3 rounded-base border border-border bg-background p-3">
                <div className="min-w-0">
                  <p className="text-body font-semibold text-textprimary">{asset.label}</p>
                  <p className="text-caption text-textmuted">{asset.hint}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {currentUrl && (
                    <img src={currentUrl} alt="" className="h-10 w-10 rounded border border-border object-cover" />
                  )}
                  <input
                    ref={asset.inputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(event) => {
                      const input = event.currentTarget;
                      const file = input.files?.[0];
                      void pickThemeAsset(asset.kind, file, input);
                    }}
                  />
                  <Button size="sm" variant="secondary" onClick={() => asset.inputRef.current?.click()}>
                    {currentUrl ? 'Replace' : 'Upload'}
                  </Button>
                  {currentUrl && (
                    <Button size="sm" variant="outline" onClick={() => updateTheme({ [asset.kind]: undefined })}>
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div>
          <p className="mb-2 text-body font-semibold text-textprimary">Live preview</p>
          <div className="mx-auto max-w-[620px]">
            <TicketCard event={previewEvent} {...sampleTicketProps(previewEvent)} sample />
          </div>
          <p className="mt-2 text-caption text-textmuted">
            Preview only — every issued ticket uses this design with its own holder, seat and unique QR code.
          </p>
        </div>
      </Section>

      <Section title="Agenda / programme schedule" hint="Optional schedule items shown to attendees (separate from the event programme selection).">
        <div className="flex items-center justify-between gap-3">
          <p className="text-caption text-textmuted">Add items like opening, keynote, or ceremony times.</p>
          <button type="button" onClick={() => setAgenda((rows) => [...rows, emptyAgenda(rowKey('agenda'))])} className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-button text-primary transition-opacity duration-200 hover:opacity-80">
            <Add size={16} /> Add item
          </button>
        </div>
        {agenda.length === 0 ? (
          <p className="text-caption text-textmuted">No agenda items yet.</p>
        ) : (
          <div className="space-y-3">
            {agenda.map((row, index) => (
              <div key={row.key} className="rounded-base border border-border bg-background p-3.5">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1"><Field label="Title"><Input value={row.title} onChange={(e) => updateAgenda(index, { title: e.target.value })} placeholder="Opening Ceremony" /></Field></div>
                  <button type="button" aria-label={`Remove agenda item ${index + 1}`} onClick={() => setAgenda((rows) => rows.filter((_, i) => i !== index))} className="mt-6 shrink-0 text-textmuted transition-colors duration-200 hover:text-danger"><CloseCircle size={18} /></button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <Field label="Time" hint={row.time ? undefined : 'Pick start time'}><Input type="time" value={row.time} onChange={(e) => updateAgenda(index, { time: e.target.value })} leading={<Timer size={18} />} /></Field>
                  <Field label="Location"><Input value={row.location} onChange={(e) => updateAgenda(index, { location: e.target.value })} placeholder="Main hall" /></Field>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Organizer contact information" hint="Required for event organizers. This information is stored privately and not shown on public event pages.">
        <div className="grid grid-cols-1 gap-4 tablet:grid-cols-2">
          <Field label="Telephone number" required error={errors.organizerPhone ?? null} hint="Ghana or international format.">
            <Input value={organizerPhone} onChange={(e) => { setOrganizerPhone(e.target.value); if (errors.organizerPhone) setFieldError('organizerPhone', null); }} invalid={Boolean(errors.organizerPhone)} placeholder="e.g. 0241234567" leading={<Call size={18} />} />
          </Field>
          <Field label="Ghana Card number" error={errors.ghanaCardNumber ?? null} hint="Optional. Format: GHA-XXXXXXXXX-X">
            <Input value={ghanaCardNumber} onChange={(e) => { setGhanaCardNumber(e.target.value.toUpperCase()); if (errors.ghanaCardNumber) setFieldError('ghanaCardNumber', null); }} invalid={Boolean(errors.ghanaCardNumber)} placeholder="GHA-XXXXXXXXX-X" />
          </Field>
        </div>
        <Field label="Residential address / house number" required error={errors.residentialAddress ?? null}>
          <Input value={residentialAddress} onChange={(e) => { setResidentialAddress(e.target.value); if (errors.residentialAddress) setFieldError('residentialAddress', null); }} invalid={Boolean(errors.residentialAddress)} placeholder="House number, street, area" />
        </Field>
        <div className="grid grid-cols-1 gap-4 tablet:grid-cols-2">
          <Field label="GhanaPost GPS digital address" error={errors.digitalAddress ?? null} hint="Optional. e.g. GA-183-8164">
            <Input value={digitalAddress} onChange={(e) => { setDigitalAddress(e.target.value.toUpperCase()); if (errors.digitalAddress) setFieldError('digitalAddress', null); }} invalid={Boolean(errors.digitalAddress)} placeholder="GA-183-8164" />
          </Field>
          <Field label="Landmark" hint="Optional">
            <Input value={landmark} onChange={(e) => setLandmark(e.target.value)} placeholder="Nearby landmark" />
          </Field>
        </div>
        {!profileLoaded && uid && <p className="text-caption text-textmuted">Loading your saved organizer details...</p>}
      </Section>

      <section className="space-y-3 pb-4">
        <Button fullWidth size="lg" loading={saving} disabled={savingDraft} onClick={() => void submit()}>
          {isEditing && initial?.status !== 'draft' ? 'Save changes' : 'Submit for review'}
        </Button>
        {(!isEditing || initial?.status === 'draft') && (
          <Button fullWidth size="lg" variant="outline" loading={savingDraft} disabled={saving} onClick={() => void saveDraft()}>
            Save as draft
          </Button>
        )}
      </section>

      <Sheet open={coverOpen} onClose={() => setCoverOpen(false)} title="Choose cover image">
        <div className="grid grid-cols-2 gap-3 tablet:grid-cols-3">
          <button type="button" onClick={() => coverFileRef.current?.click()} className="col-span-2 flex h-20 items-center justify-center gap-2 rounded-md border border-dashed border-border text-textmuted transition-colors duration-200 hover:border-primary hover:text-primary tablet:col-span-3">
            <Import size={22} /><span className="text-body font-bold">Upload from your device</span>
          </button>
          {COVERS.map((preset) => (
            <button key={preset.name} type="button" onClick={() => { setCover(assetUrl(preset.src)); setCoverOpen(false); }} className={`overflow-hidden rounded-md border transition-colors duration-200 ${cover === assetUrl(preset.src) ? 'border-primary' : 'border-border hover:border-primary'}`}>
              <img src={assetUrl(preset.src)} alt={`${preset.label} cover preset`} loading="lazy" className="aspect-video w-full object-cover" />
              <span className="block px-2 py-1.5 text-caption text-textmuted">{preset.label}</span>
            </button>
          ))}
        </div>
        <input ref={coverFileRef} type="file" accept="image/*,video/*" className="hidden" onChange={(event) => void pickCover(event)} />
      </Sheet>

      <Sheet open={placeOpen} onClose={() => setPlaceOpen(false)} title="Pin venue location" footer={<><Button variant="secondary" onClick={() => setPlaceOpen(false)}>Cancel</Button><Button onClick={() => { if (placeDraft) { setLat(placeDraft.lat); setLng(placeDraft.lng); } setPlaceOpen(false); }}>Done</Button></>}>
        <div className="space-y-2">
          <p className="text-caption text-textmuted">Select a reference point. You can also keep custom coordinates by choosing the closest area.</p>
          {[
            { name: 'Accra', lat: 5.6037, lng: -0.187 },
            { name: 'Kumasi', lat: 6.6885, lng: -1.6244 },
            { name: 'Tamale', lat: 9.4034, lng: -0.8393 },
            { name: 'Takoradi', lat: 4.898, lng: -1.76 },
            { name: 'Cape Coast', lat: 5.1063, lng: -1.2466 },
            { name: 'Tema', lat: 5.6696, lng: -0.0166 },
            { name: 'Sunyani', lat: 7.3333, lng: -2.3333 },
            { name: 'Ho', lat: 6.6111, lng: 0.4714 },
          ].map((place) => {
            const selected = placeDraft != null && Math.abs(placeDraft.lat - place.lat) < 0.0001 && Math.abs(placeDraft.lng - place.lng) < 0.0001;
            return (
              <button key={place.name} type="button" onClick={() => setPlaceDraft({ lat: place.lat, lng: place.lng })} className={`flex w-full items-center gap-3 rounded-md border px-3.5 py-3 text-left transition-colors duration-200 ${selected ? 'border-primary bg-primary-6' : 'border-border hover:border-primary'}`}>
                <Map1 size={16} className={selected ? 'text-primary' : 'text-textmuted'} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-semibold text-textprimary">{place.name}</span>
                  <span className="block truncate text-caption text-textmuted">{place.lat.toFixed(4)}, {place.lng.toFixed(4)}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Sheet>

      <Sheet open={previewOpen} onClose={() => setPreviewOpen(false)} title="Preview">
        <div className="space-y-3">
          {previewEvent.coverImageUrl && <CoverMedia url={previewEvent.coverImageUrl} className="h-[140px] w-full rounded-md object-cover" />}
          <h3 className="text-subtitle text-textprimary">{previewEvent.title || 'Untitled event'}</h3>
          <p className="text-body text-textmuted">{previewEvent.description.length > 0 ? previewEvent.description : '(No description)'}</p>
          <p className="text-body text-textmuted">{previewEvent.venue}{previewEvent.venueAddress ? `, ${previewEvent.venueAddress}` : ''} Â· {dateLabel(previewEvent.date)}</p>
          {previewEvent.programme && <p className="text-caption text-textmuted">Programme: {previewEvent.programme}</p>}
          {previewEvent.ticketTypes.length > 0 && (
            <div className="border-t border-border pt-3">
              {previewEvent.ticketTypes.map((ticket) => (
                <p key={ticket.name} className="text-body text-textprimary">{ticket.name}: GHS {ticket.effectivePrice.toFixed(2)}{ticket.hasEarlyBird ? ' (Early-bird)' : ''}</p>
              ))}
            </div>
          )}
        </div>
        <div className="mt-5"><Button fullWidth variant="outline" onClick={() => setPreviewOpen(false)}>Close</Button></div>
      </Sheet>

      <ConfirmDialog open={discardOpen} title="Discard?" body="Unsaved details will be lost." confirmLabel="Discard" cancelLabel="Keep editing" danger onCancel={() => setDiscardOpen(false)} onConfirm={() => { setDiscardOpen(false); navigate('/organizer/events'); }} />
    </div>
  );
}


