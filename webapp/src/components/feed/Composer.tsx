import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Add,
  ArrowDown2,
  ArrowUp2,
  Calendar1,
  Image as ImageIcon,
  SearchNormal,
  TickCircle,
  Trash,
  Video,
} from 'iconsax-react';
import { Avatar, Button, ConfirmDialog, Input, Sheet } from '../ui';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { useLive } from '../../db/live';
import { db } from '../../db/db';
import { Event, Post } from '../../models';
import { postService } from '../../services';
import {
  MediaSizeError,
  MediaValidationError,
  POST_MEDIA_LIMITS,
  formatBytes,
  readFileAsDataUrlWithProgress,
  validateMediaFile,
  type MediaKind,
} from '../../lib/media';

type PublishMode = 'post_only' | 'existing_event' | 'new_event';

interface DraftMedia {
  id: string;
  name: string;
  kind: MediaKind;
  size: number;
  url: string; // data URL
  previewUrl: string;
}

interface ComposerDraft {
  text: string;
  mode: PublishMode;
  selectedEventId: string;
  media: DraftMedia[];
}

const DRAFT_KEY = 'eventhub.composer.draft.v1';
const SOFT_CHAR_LIMIT = 500;

function uidLocal() {
  return `m_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function loadDraft(): ComposerDraft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ComposerDraft>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      text: typeof parsed.text === 'string' ? parsed.text : '',
      mode: parsed.mode === 'existing_event' || parsed.mode === 'new_event' ? parsed.mode : 'post_only',
      selectedEventId: typeof parsed.selectedEventId === 'string' ? parsed.selectedEventId : '',
      media: Array.isArray(parsed.media)
        ? parsed.media.filter((m): m is DraftMedia => !!m && typeof m === 'object' && typeof (m as DraftMedia).url === 'string')
        : [],
    };
  } catch {
    return null;
  }
}

function saveDraft(draft: ComposerDraft) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // ignore storage quota errors; composer state remains in memory
  }
}

function clearDraft() {
  try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
}

function modeLabel(mode: PublishMode): string {
  if (mode === 'existing_event') return 'Post about an existing event';
  if (mode === 'new_event') return 'Create a new event and post';
  return 'Normal post (no event)';
}

export function Composer({ autoOpen = false }: { autoOpen?: boolean }) {
  const { uid, user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const fileRef = useRef<HTMLInputElement>(null);
  const restored = useRef(false);

  const initial = useMemo(() => loadDraft(), []);
  const [open, setOpen] = useState(autoOpen || Boolean(initial && (initial.text || initial.media.length > 0 || initial.selectedEventId)));
  const [text, setText] = useState(initial?.text ?? '');
  const [mode, setMode] = useState<PublishMode>(initial?.mode ?? 'post_only');
  const [selectedEventId, setSelectedEventId] = useState(initial?.selectedEventId ?? '');
  const [media, setMedia] = useState<DraftMedia[]>(initial?.media ?? []);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [eventPickerOpen, setEventPickerOpen] = useState(false);
  const [eventQuery, setEventQuery] = useState('');
  const [uploadState, setUploadState] = useState<{ active: boolean; overall: number; current: string; done: number; total: number; errors: string[] }>({
    active: false, overall: 0, current: '', done: 0, total: 0, errors: [],
  });

  // Restore / accept created event return.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const createdEventId = searchParams.get('createdEventId') || sessionStorage.getItem('eventhub.composer.createdEventId') || '';
    const wantsCompose = searchParams.get('compose') === '1';
    if (createdEventId) {
      setSelectedEventId(createdEventId);
      setMode('existing_event');
      setOpen(true);
      sessionStorage.removeItem('eventhub.composer.createdEventId');
    }
    if (wantsCompose || createdEventId) {
      setOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('compose');
      next.delete('createdEventId');
      setSearchParams(next, { replace: true });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    saveDraft({ text, mode, selectedEventId, media });
  }, [text, mode, selectedEventId, media]);

  const eventRows = useLive<Event[]>(
    async () => {
      const rows = await db.events.toArray();
      return rows
        .map((row) => Event.fromMap(String(row.id ?? ''), row))
        .filter((e) => e.status !== 'cancelled');
    },
    [],
  ).data;

  const events = useMemo(() => eventRows ?? [], [eventRows]);

  const myEvents = useMemo(() => {
    const q = eventQuery.trim().toLowerCase();
    return events
      .filter((e) => !uid || e.ownerId === uid || e.status === 'published')
      .filter((e) => {
        if (!q) return true;
        return [e.title, e.venue, e.category].some((v) => String(v ?? '').toLowerCase().includes(q));
      })
      .sort((a, b) => (b.date?.getTime?.() ?? 0) - (a.date?.getTime?.() ?? 0))
      .slice(0, 30);
  }, [events, eventQuery, uid]);

  const selectedEvent = useMemo(() => events.find((e) => e.id === selectedEventId) ?? null, [events, selectedEventId]);

  const totalBytes = media.reduce((sum, m) => sum + m.size, 0);

  function pickFiles(kind?: MediaKind) {
    const input = fileRef.current;
    if (!input) return;
    input.accept = kind === 'video' ? 'video/mp4,video/webm' : kind === 'image' ? 'image/jpeg,image/png,image/webp' : 'image/jpeg,image/png,image/webp,video/mp4,video/webm';
    input.click();
  }

  async function onFilesSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = POST_MEDIA_LIMITS.maxFiles - media.length;
    if (remainingSlots <= 0) {
      toast.error(`You can upload up to ${POST_MEDIA_LIMITS.maxFiles} files per post.`);
      return;
    }
    const toProcess = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      toast.error(`Only ${remainingSlots} more file(s) can be added (max ${POST_MEDIA_LIMITS.maxFiles}).`);
    }

    const next: DraftMedia[] = [];
    let runningTotal = totalBytes;
    for (const file of toProcess) {
      try {
        const kind = validateMediaFile(file, POST_MEDIA_LIMITS);
        if (runningTotal + file.size > POST_MEDIA_LIMITS.maxCombinedBytes) {
          toast.error(`Adding "${file.name}" would exceed the ${formatBytes(POST_MEDIA_LIMITS.maxCombinedBytes)} total limit.`);
          continue;
        }
        const url = await readFileAsDataUrlWithProgress(file, kind === 'video' ? POST_MEDIA_LIMITS.maxVideoBytes : POST_MEDIA_LIMITS.maxImageBytes);
        next.push({ id: uidLocal(), name: file.name, kind, size: file.size, url, previewUrl: url });
        runningTotal += file.size;
      } catch (err) {
        if (err instanceof MediaSizeError) {
          toast.error(`"${file.name}" is too large. Max ${formatBytes(err.maxBytes)}.`);
        } else if (err instanceof MediaValidationError) {
          toast.error(`"${file.name}": ${err.message}`);
        } else {
          toast.error(`Could not read "${file.name}". The file may be corrupted.`);
        }
      }
    }

    if (next.length > 0) setMedia((prev) => [...prev, ...next]);
  }

  function removeMedia(id: string) {
    setMedia((prev) => prev.filter((m) => m.id !== id));
  }

  function moveMedia(id: string, dir: -1 | 1) {
    setMedia((prev) => {
      const idx = prev.findIndex((m) => m.id === id);
      if (idx < 0) return prev;
      const nextIdx = idx + dir;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  }

  function resetComposer() {
    setText('');
    setMedia([]);
    setMode('post_only');
    setSelectedEventId('');
    setConfirmOpen(false);
    setUploadState({ active: false, overall: 0, current: '', done: 0, total: 0, errors: [] });
    clearDraft();
  }

  function cancel() {
    resetComposer();
    setOpen(false);
  }

  function validateBeforeConfirm(): string | null {
    const trimmed = text.trim();
    if (!uid) return 'Sign in to publish a post.';
    if (trimmed.length === 0 && media.length === 0) return 'Add a caption or at least one media file.';
    if (media.length > POST_MEDIA_LIMITS.maxFiles) return `You can upload up to ${POST_MEDIA_LIMITS.maxFiles} files.`;
    if (totalBytes > POST_MEDIA_LIMITS.maxCombinedBytes) return `Combined media exceeds ${formatBytes(POST_MEDIA_LIMITS.maxCombinedBytes)}.`;
    for (const m of media) {
      if (!m.url || m.size <= 0) return `"${m.name}" is invalid or empty.`;
      const max = m.kind === 'video' ? POST_MEDIA_LIMITS.maxVideoBytes : POST_MEDIA_LIMITS.maxImageBytes;
      if (m.size > max) return `"${m.name}" exceeds the ${formatBytes(max)} limit.`;
    }
    if (mode === 'existing_event' && !selectedEventId) return 'Select an event to associate with this post.';
    if (mode === 'existing_event' && selectedEventId) {
      const ev = events.find((e) => e.id === selectedEventId);
      if (!ev) return 'The selected event could not be found. Please choose another event.';
      // permission: allow owner or admin-like case; local app allows association if event exists.
    }
    return null;
  }

  function onPublishClick(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const err = validateBeforeConfirm();
    if (err) { toast.error(err); return; }
    setConfirmOpen(true);
  }

  async function confirmPublish() {
    if (busy) return;
    const err = validateBeforeConfirm();
    if (err) { toast.error(err); setConfirmOpen(false); return; }
    setBusy(true);
    setConfirmOpen(false);
    const total = media.length;
    setUploadState({ active: true, overall: total === 0 ? 30 : 5, current: total === 0 ? 'Publishing post...' : 'Preparing media...', done: 0, total, errors: [] });
    try {
      // Simulated per-file processing progress (files are already read/validated locally).
      for (let i = 0; i < media.length; i++) {
        const m = media[i];
        setUploadState((s) => ({ ...s, current: `Processing ${m.name} (${i + 1}/${total})`, overall: Math.round(((i) / Math.max(total, 1)) * 80) + 5, done: i, total }));
        // allow UI to paint
        await new Promise((r) => setTimeout(r, 120));
      }
      setUploadState((s) => ({ ...s, current: 'Publishing post...', overall: 90, done: total, total }));

      await postService.createPost(new Post({
        id: '',
        authorId: uid as string,
        eventId: mode === 'existing_event' && selectedEventId ? selectedEventId : undefined,
        text: text.trim(),
        mediaUrl: media[0]?.url ?? '',
        mediaUrls: media.map((m) => m.url),
        mediaItems: media.map((m) => ({ url: m.url, kind: m.kind })),
        isVideo: media.length > 0 && media.every((m) => m.kind === 'video'),
        timestamp: new Date(),
      }));

      setUploadState((s) => ({ ...s, current: 'Published', overall: 100, done: total, total }));
      toast.success('Your post has been published.');
      resetComposer();
      setOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setUploadState((s) => ({ ...s, active: false, errors: [...s.errors, msg] }));
      toast.error(`Could not publish post: ${msg}`);
    } finally {
      setBusy(false);
      setUploadState((s) => ({ ...s, active: false }));
    }
  }

  function startCreateEventFlow() {
    if (!uid) { toast.error('Sign in to create an event.'); return; }
    saveDraft({ text, mode: 'new_event', selectedEventId, media });
    setMode('new_event');
    navigate('/organizer/events/new?returnTo=composer');
  }

  const name = (user?.name ?? '').trim() || 'Guest';

  if (!open) {
    return (
      <div className="rounded-lg border border-feedborder bg-feedsurface p-3">
        <div className="flex items-center gap-3">
          <Avatar name={name} url={user?.avatarUrl} size={40} />
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="h-10 min-w-0 flex-1 truncate rounded-pill border border-feedborder bg-feedraised/50 px-4 text-left text-body text-feedmuted transition-colors duration-200 hover:border-primary hover:text-feedtext"
          >
            Share an update...
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <form onSubmit={onPublishClick} className="animate-fadeup rounded-lg border border-feedborder bg-feedsurface p-4">
        <div className="flex items-start gap-3">
          <Avatar name={name} url={user?.avatarUrl} size={40} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-subtitle text-feedtext">Create a post</p>
                <p className="mt-0.5 text-caption text-feedmuted">Share an update, media, or an event with the community.</p>
              </div>
              <button type="button" onClick={cancel} className="text-caption font-semibold text-feedmuted hover:text-feedtext">Close</button>
            </div>

            <textarea
              value={text}
              rows={3}
              aria-label="Post caption"
              placeholder="What is happening in your circle?"
              onChange={(event) => {
                const el = event.currentTarget;
                setText(el.value);
                el.style.height = 'auto';
                el.style.height = `${Math.max(96, el.scrollHeight)}px`;
              }}
              className="mt-3 min-h-[96px] w-full resize-none rounded-md border border-feedborder bg-feedraised px-3.5 py-3 text-body text-feedtext placeholder:text-feedmuted transition-colors duration-200 focus:border-primary focus:outline-none"
            />
            <div className="mt-1 flex justify-between text-caption text-feedmuted">
              <span>{text.length >= SOFT_CHAR_LIMIT ? `${text.length} characters` : 'Caption'}</span>
              <span>{text.length}</span>
            </div>

            {/* Publishing type */}
            <div className="mt-4 rounded-md border border-feedborder bg-feedraised/30 p-3">
              <p className="text-caption font-bold uppercase tracking-wider text-feedmuted">Publishing type</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {([
                  ['post_only', 'Post only', 'General update, photos, or videos.'],
                  ['existing_event', 'Existing event', 'Attach this post to an event on EventHub.'],
                  ['new_event', 'New event', 'Create an event, then come back to post.'],
                ] as const).map(([value, label, desc]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setMode(value);
                      if (value === 'new_event') {
                        // keep draft, do not force navigation until user clicks action
                      }
                      if (value !== 'existing_event') setEventPickerOpen(false);
                    }}
                    className={`rounded-md border px-3 py-3 text-left transition-colors duration-200 ${mode === value ? 'border-primary bg-primary/10' : 'border-feedborder bg-feedsurface hover:border-primary/40'}`}
                  >
                    <span className="block text-caption font-bold text-feedtext">{label}</span>
                    <span className="mt-1 block text-[11px] text-feedmuted">{desc}</span>
                  </button>
                ))}
              </div>

              {mode === 'existing_event' && (
                <div className="mt-3 space-y-3">
                  {selectedEvent ? (
                    <div className="flex items-center gap-3 rounded-md border border-border bg-surface p-3">
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-md bg-neutralbg">
                        {selectedEvent.coverImageUrl ? <img src={selectedEvent.coverImageUrl} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-textmuted"><Calendar1 size={20} /></div>}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-body font-semibold text-textprimary">{selectedEvent.title}</p>
                        <p className="truncate text-caption text-textmuted">{selectedEvent.date?.toLocaleDateString?.() ?? ''}{selectedEvent.venue ? ` · ${selectedEvent.venue}` : ''}</p>
                      </div>
                      <Button type="button" variant="secondary" size="sm" onClick={() => setEventPickerOpen(true)}>Change</Button>
                    </div>
                  ) : (
                    <Button type="button" variant="secondary" size="sm" icon={<SearchNormal size={16} />} onClick={() => setEventPickerOpen(true)}>
                      Select event
                    </Button>
                  )}
                </div>
              )}

              {mode === 'new_event' && (
                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-body font-semibold text-textprimary">Create a new event</p>
                    <p className="text-caption text-textmuted">Your post draft will be saved here and restored when you return.</p>
                  </div>
                  <Button type="button" size="sm" onClick={startCreateEventFlow}>Create new event</Button>
                </div>
              )}
            </div>

            {/* Media */}
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-caption font-bold uppercase tracking-wider text-feedmuted">Media</p>
                  <p className="mt-1 text-caption text-feedmuted">Images up to {formatBytes(POST_MEDIA_LIMITS.maxImageBytes)}, videos up to {formatBytes(POST_MEDIA_LIMITS.maxVideoBytes)}, total up to {formatBytes(POST_MEDIA_LIMITS.maxCombinedBytes)}.</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="ghost" size="sm" icon={<ImageIcon size={16} />} onClick={() => pickFiles('image')}>Photo</Button>
                  <Button type="button" variant="ghost" size="sm" icon={<Video size={16} />} onClick={() => pickFiles('video')}>Video</Button>
                  <Button type="button" variant="ghost" size="sm" icon={<Add size={16} />} onClick={() => pickFiles()}>Add files</Button>
                </div>
              </div>

              {media.length > 0 && (
                <div className="mt-3 space-y-3">
                  <div className="flex items-center justify-between text-caption text-feedmuted">
                    <span>{media.length} file(s) selected</span>
                    <span>Total {formatBytes(totalBytes)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {media.map((item, index) => (
                      <div key={item.id} className="overflow-hidden rounded-md border border-feedborder bg-feedraised">
                        <div className="relative aspect-square bg-black/20">
                          {item.kind === 'video' ? (
                            <video src={item.previewUrl} className="h-full w-full object-cover" muted playsInline controls />
                          ) : (
                            <img src={item.previewUrl} alt={item.name} className="h-full w-full object-cover" />
                          )}
                          <span className="absolute left-2 top-2 rounded-md bg-black/60 px-2 py-0.5 text-[10px] font-bold uppercase text-white">{item.kind}</span>
                        </div>
                        <div className="p-2">
                          <p className="truncate text-[11px] font-semibold text-feedtext">{item.name}</p>
                          <p className="text-[11px] text-feedmuted">{formatBytes(item.size)}</p>
                          <div className="mt-2 flex items-center gap-1">
                            <button type="button" aria-label="Move media up" onClick={() => moveMedia(item.id, -1)} disabled={index === 0} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-feedborder text-feedmuted disabled:opacity-40"><ArrowUp2 size={14} /></button>
                            <button type="button" aria-label="Move media down" onClick={() => moveMedia(item.id, 1)} disabled={index === media.length - 1} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-feedborder text-feedmuted disabled:opacity-40"><ArrowDown2 size={14} /></button>
                            <button type="button" aria-label="Remove media" onClick={() => removeMedia(item.id)} className="ml-auto inline-flex h-7 w-7 items-center justify-center rounded-md border border-danger/20 text-danger"><Trash size={14} /></button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Upload/progress */}
            {uploadState.active && (
              <div className="mt-4 rounded-md border border-primary/20 bg-primary-6 p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-caption font-semibold text-textprimary">{uploadState.current || 'Publishing...'}</p>
                  <p className="text-caption text-textmuted">{uploadState.overall}%</p>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-primary/10">
                  <div className="h-full rounded-full bg-primary transition-all duration-200" style={{ width: `${uploadState.overall}%` }} />
                </div>
                {uploadState.total > 0 && <p className="mt-2 text-[11px] text-textmuted">{uploadState.done}/{uploadState.total} files processed</p>}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-feedborder pt-3">
              <p className="text-caption text-feedmuted">{modeLabel(mode)}</p>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={cancel} disabled={busy}>Cancel</Button>
                <Button type="submit" size="sm" loading={busy} disabled={busy || (text.trim() === '' && media.length === 0)}>
                  Publish
                </Button>
              </div>
            </div>
          </div>
        </div>

        <input ref={fileRef} type="file" multiple className="hidden" onChange={onFilesSelected} />
      </form>

      {/* Confirmation */}
      <ConfirmDialog
        open={confirmOpen}
        title="Confirm publication"
        body={
          `Publish this ${mode === 'existing_event' ? 'event post' : 'post'}?\n\n` +
          `Type: ${modeLabel(mode)}\n` +
          `Caption: ${text.trim() ? (text.trim().length > 120 ? text.trim().slice(0, 120) + '…' : text.trim()) : '(No caption)'}\n` +
          `Media: ${media.length === 0 ? 'None' : `${media.length} file(s), ${formatBytes(totalBytes)}`}\n` +
          `Event: ${mode === 'existing_event' ? (selectedEvent?.title ?? 'Selected event') : 'None'}`
        }
        confirmLabel="Confirm and publish"
        cancelLabel="Go back / Edit"
        onConfirm={() => void confirmPublish()}
        onCancel={() => setConfirmOpen(false)}
      />

      {/* Event picker */}
      <Sheet open={eventPickerOpen} onClose={() => setEventPickerOpen(false)} title="Select an event">
        <div className="space-y-3 p-4">
          <Input value={eventQuery} onChange={(e) => setEventQuery(e.target.value)} placeholder="Search events by title, venue, or category" aria-label="Search events" />
          <div className="max-h-[60vh] space-y-2 overflow-y-auto">
            {myEvents.length === 0 ? (
              <p className="py-8 text-center text-body text-textmuted">No matching events found.</p>
            ) : myEvents.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => { setSelectedEventId(ev.id); setMode('existing_event'); setEventPickerOpen(false); }}
                className={`flex w-full items-center gap-3 rounded-md border p-3 text-left transition-colors duration-200 ${selectedEventId === ev.id ? 'border-primary bg-primary-6' : 'border-border bg-surface hover:bg-neutralbg'}`}
              >
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-md bg-neutralbg">
                  {ev.coverImageUrl ? <img src={ev.coverImageUrl} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-textmuted"><Calendar1 size={18} /></div>}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body font-semibold text-textprimary">{ev.title}</p>
                  <p className="truncate text-caption text-textmuted">{ev.date?.toLocaleDateString?.() ?? ''}{ev.venue ? ` · ${ev.venue}` : ev.category ? ` · ${ev.category}` : ''}</p>
                </div>
                {selectedEventId === ev.id && <TickCircle size={18} className="shrink-0 text-primary" variant="Bold" />}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
            <Button type="button" variant="secondary" onClick={() => { setSelectedEventId(''); }}>Clear selection</Button>
            <Button type="button" variant="secondary" onClick={() => setEventPickerOpen(false)}>Done</Button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
