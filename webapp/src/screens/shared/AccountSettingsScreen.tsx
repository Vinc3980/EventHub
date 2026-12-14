/**
 * `/settings/account` — profile details and private organizer information.
 */
import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight3, Call, Camera, Location, Personalcard, Sms, TickCircle, User, UserMinus } from 'iconsax-react';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { formatDateLong } from '../../lib/format';
import { AuthService } from '../../services/authService';
import { Avatar, Button, Field, Input, Skeleton, Textarea } from '../../components/ui';
import { RowContent, ROW_BASE, SectionCard, SectionHeader } from './settingsKit';

function isValidGhanaPhone(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  if (/^0\d{9}$/.test(v)) return true;
  if (/^\+233\d{9}$/.test(v)) return true;
  if (/^\+[1-9]\d{7,14}$/.test(v)) return true;
  return false;
}
function isValidGhanaCard(value: string): boolean { return /^GHA-\d{9}-\d$/i.test(value.trim()); }
function isValidDigitalAddress(value: string): boolean { return /^[A-Z]{2}-\d{3,4}-\d{3,4}$/i.test(value.trim()); }

export default function AccountSettingsScreen() {
  const { uid, user } = useAuth();
  const authService = useMemo(() => new AuthService(), []);
  const { toast } = useToast();

  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const bioRef = useRef<HTMLTextAreaElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const ghanaCardRef = useRef<HTMLInputElement>(null);
  const residentialRef = useRef<HTMLInputElement>(null);
  const digitalRef = useRef<HTMLInputElement>(null);
  const landmarkRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | null>>({});

  async function saveProfile() {
    if (!uid) return;
    const phone = (phoneRef.current?.value ?? '').trim();
    const residentialAddress = (residentialRef.current?.value ?? '').trim();
    const ghanaCardNumber = (ghanaCardRef.current?.value ?? '').trim().toUpperCase();
    const digitalAddress = (digitalRef.current?.value ?? '').trim().toUpperCase();
    const landmark = (landmarkRef.current?.value ?? '').trim();

    const next: Record<string, string | null> = {};
    if (phone && !isValidGhanaPhone(phone)) next.phone = 'Enter a valid Ghana number (e.g. 0241234567 or +233241234567) or international number.';
    if (!residentialAddress) next.residentialAddress = 'Residential address / house number is required for organizers.';
    if (ghanaCardNumber && !isValidGhanaCard(ghanaCardNumber)) next.ghanaCardNumber = 'Ghana Card must match GHA-XXXXXXXXX-X.';
    if (digitalAddress && !isValidDigitalAddress(digitalAddress)) next.digitalAddress = 'Digital address must match a format like GA-183-8164.';
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    setSaving(true);
    await authService.updateProfile({
      uid,
      name: (nameRef.current?.value ?? '').trim(),
      phone,
      bio: (bioRef.current?.value ?? '').trim(),
      ghanaCardNumber,
      residentialAddress,
      digitalAddress,
      landmark,
    });
    setSaving(false);
    toast('Profile updated.');
  }

  function pickPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !uid) return;
    const reader = new FileReader();
    reader.onload = () => {
      void authService.updateProfile({ uid, avatarUrl: String(reader.result ?? '') });
    };
    reader.readAsDataURL(file);
  }

  if (!user || !uid) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading account">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section>
        <SectionHeader icon={<User size={16} />} title="Profile" />
        <SectionCard>
          <div className="flex flex-col items-center px-4 pb-3 pt-5">
            <Avatar name={user.name || 'Guest'} url={user.avatarUrl} size={72} ring />
            <button type="button" onClick={() => photoRef.current?.click()} className="mt-2.5 inline-flex items-center gap-1.5 text-caption font-bold text-primary transition-opacity duration-200 hover:opacity-80">
              <Camera size={16} /> Change photo
            </button>
            <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={pickPhoto} aria-label="Change photo" />
          </div>
          <div className="divide-y divide-border border-t border-border">
            <div className="px-4 py-3"><Field label="Name"><Input ref={nameRef} defaultValue={user.name} autoComplete="name" leading={<User size={18} />} /></Field></div>
            <div className="px-4 py-3"><Field label="Phone number" error={errors.phone ?? null} hint="Used as organizer contact when you create events."><Input ref={phoneRef} defaultValue={user.phone} type="tel" autoComplete="tel" leading={<Call size={18} />} invalid={Boolean(errors.phone)} /></Field></div>
            <div className="px-4 py-3"><Field label="Bio"><Textarea ref={bioRef} defaultValue={user.bio} rows={3} maxLength={200} /></Field></div>
            <div className="px-4 py-3"><Field label="Email" hint="Contact support to change your email."><Input value={user.email} readOnly disabled placeholder="No email on file" leading={<Sms size={18} />} /></Field></div>
            <div className="flex items-center justify-between px-4 py-3.5"><span className="text-body text-textmuted">Member since</span><span className="text-body font-semibold text-textprimary">{formatDateLong(user.createdAt)}</span></div>
          </div>
        </SectionCard>
      </section>

      <section>
        <SectionHeader icon={<Personalcard size={16} />} title="Organizer information" />
        <SectionCard>
          <div className="space-y-0 divide-y divide-border">
            <div className="px-4 py-4">
              <p className="text-caption text-textmuted">Private organizer details used for event management. Ghana Card and residential details are not shown on public event pages.</p>
            </div>
            <div className="px-4 py-3"><Field label="Ghana Card number" error={errors.ghanaCardNumber ?? null} hint="Optional. Format: GHA-XXXXXXXXX-X"><Input ref={ghanaCardRef} defaultValue={user.ghanaCardNumber} placeholder="GHA-XXXXXXXXX-X" /></Field></div>
            <div className="px-4 py-3"><Field label="Residential address / house number" required error={errors.residentialAddress ?? null}><Input ref={residentialRef} defaultValue={user.residentialAddress} placeholder="House number, street, area" leading={<Location size={18} />} invalid={Boolean(errors.residentialAddress)} /></Field></div>
            <div className="px-4 py-3"><Field label="GhanaPost GPS digital address" error={errors.digitalAddress ?? null} hint="Optional. e.g. GA-183-8164"><Input ref={digitalRef} defaultValue={user.digitalAddress} placeholder="GA-183-8164" /></Field></div>
            <div className="px-4 py-3"><Field label="Landmark" hint="Optional"><Input ref={landmarkRef} defaultValue={user.landmark} placeholder="Nearby landmark" /></Field></div>
          </div>
        </SectionCard>
        <div className="mt-3.5">
          <Button fullWidth loading={saving} icon={<TickCircle size={18} />} onClick={() => void saveProfile()}>Save changes</Button>
        </div>
      </section>

      <section>
        <SectionHeader icon={<UserMinus size={16} />} title="More" />
        <SectionCard>
          <Link to="/settings/blocked" className={`${ROW_BASE} transition-colors duration-200 hover:bg-primary-6`}>
            <RowContent icon={<UserMinus size={17} />} title="Blocked accounts" subtitle={`${user.blockedUids.length} blocked`} trailing={<ArrowRight3 size={16} className="shrink-0 text-textmuted" />} />
          </Link>
        </SectionCard>
      </section>
    </div>
  );
}
