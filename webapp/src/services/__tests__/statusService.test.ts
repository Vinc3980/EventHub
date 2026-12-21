import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/db';
import { STATUS_TTL_MS } from '../../lib/constants';
import { UserStatus } from '../../models';
import { Report } from '../../models';
import { firstValue, putUser } from '../../test/helpers';
import { resetDatabase } from '../../test/setup';
import {
  STATUS_ACCESS_ERROR,
  STATUS_CONFIG,
  STATUS_OWNER_ERROR,
  StatusService,
} from '../statusService';
import { reportService } from '../reportService';

const PNG_URL = 'data:image/png;base64,iVBORw0KGgo=';
const MP4_URL = 'data:video/mp4;base64,AAAA';

async function putStatus(seed: {
  id: string;
  authorId: string;
  text?: string;
  visibility?: 'public' | 'followers' | 'contacts';
  createdAt: Date;
  expiresAt?: Date;
  mediaUrl?: string;
  mediaKind?: '' | 'image' | 'video';
  viewedBy?: string[];
}): Promise<string> {
  const row = new UserStatus({
    id: seed.id,
    authorId: seed.authorId,
    text: seed.text ?? '',
    mediaUrl: seed.mediaUrl ?? '',
    mediaKind: seed.mediaKind ?? '',
    visibility: seed.visibility ?? 'public',
    createdAt: seed.createdAt,
    expiresAt: seed.expiresAt ?? new Date(seed.createdAt.getTime() + STATUS_CONFIG.ttlMs),
    viewedBy: seed.viewedBy ?? [],
  });
  await db.statuses.put({ ...row.toMap(), id: seed.id });
  return seed.id;
}

describe('StatusService', () => {
  const service = new StatusService();

  beforeEach(async () => {
    await resetDatabase();
    await putUser({ uid: 'u1', name: 'Ama Mensah' });
    await putUser({ uid: 'u2', name: 'Kofi Boateng' });
    await putUser({ uid: 'u3', name: 'Esi Owusu' });
    await putUser({ uid: 'blocked', name: 'Blocked User' });
    await db.chats.put({
      id: 'c-1',
      type: 'group',
      memberIds: ['u1', 'u2'],
      organizerId: 'u1',
      attendeeIds: ['u2'],
    });
  });

  it('publishes text and image/video statuses with a configurable 24h lifetime', async () => {
    expect(STATUS_CONFIG.ttlMs).toBe(STATUS_TTL_MS);
    expect(STATUS_TTL_MS).toBe(24 * 60 * 60 * 1000);
    expect(STATUS_CONFIG.visibilities).toEqual(['public', 'followers', 'contacts']);

    const createdAt = new Date('2026-12-18T10:00:00.000Z');
    const id = await service.publishStatus('u1', {
      text: '  Live tonight  ',
      visibility: 'contacts',
      createdAt,
    });
    expect(id).toMatch(/^status-/);
    const stored = await service.getStatus(id);
    expect(stored).not.toBeNull();
    expect(stored?.text).toBe('Live tonight');
    expect(stored?.visibility).toBe('contacts');
    expect(stored?.createdAt.toISOString()).toBe(createdAt.toISOString());
    expect(stored?.expiresAt.getTime()).toBe(createdAt.getTime() + STATUS_TTL_MS);
    expect(stored?.viewedBy).toEqual([]);

    const imageId = await service.publishStatus('u1', {
      mediaUrl: PNG_URL,
      mediaKind: 'image',
      mediaMime: 'image/png',
      mediaName: 'story.png',
      mediaSize: 120,
      createdAt,
    });
    const image = await service.getStatus(imageId);
    expect(image?.mediaKind).toBe('image');
    expect(image?.mediaUrl).toBe(PNG_URL);

    const videoId = await service.publishStatus('u1', {
      text: 'aftermovie',
      mediaUrl: MP4_URL,
      mediaKind: 'video',
      mediaMime: 'video/mp4',
      mediaName: 'clip.mp4',
      mediaSize: 5000,
      visibility: 'followers',
    });
    expect((await service.getStatus(videoId))?.mediaKind).toBe('video');
    expect((await service.getStatus(videoId))?.visibility).toBe('followers');
  });

  it('rejects empty, oversized, unsupported or unsafe statuses', async () => {
    await expect(service.publishStatus('', { text: 'hi' })).rejects.toThrow('Sign in');
    await expect(service.publishStatus('missing', { text: 'hi' })).rejects.toThrow('Account not found');
    await expect(service.publishStatus('u1', { text: '   ' })).rejects.toThrow('Add text');
    await expect(
      service.publishStatus('u1', { text: 'a'.repeat(STATUS_CONFIG.maxTextLength + 1) }),
    ).rejects.toThrow('characters or fewer');
    await expect(
      service.publishStatus('u1', { mediaUrl: PNG_URL, mediaKind: '', mediaMime: 'image/png', mediaSize: 10 }),
    ).rejects.toThrow('must be an image or a video');
    await expect(
      service.publishStatus('u1', {
        mediaUrl: 'data:application/pdf;base64,JVBERi0=',
        mediaKind: 'image',
        mediaMime: 'application/pdf',
        mediaName: 'doc.pdf',
        mediaSize: 10,
      }),
    ).rejects.toThrow();
    await expect(
      service.publishStatus('u1', {
        mediaUrl: 'javascript:alert(1)',
        mediaKind: 'image',
        mediaMime: 'image/png',
        mediaName: 'x.png',
        mediaSize: 10,
      }),
    ).rejects.toMatchObject({ code: 'unsafe-url' });
    const fallbackId = await service.publishStatus('u1', {
      text: 'secret',
      visibility: 'nonsense' as 'public',
    });
    expect((await service.getStatus(fallbackId))?.visibility).toBe('public');
  });

  it('canViewStatus enforces public / followers / contacts and blocking rules', async () => {
    const now = new Date('2026-12-18T12:00:00.000Z');
    const base = {
      authorId: 'u1',
      expiresAt: new Date(now.getTime() + 60_000),
    };
    // Own statuses always pass.
    expect(await service.canViewStatus({ ...base, visibility: 'contacts' }, 'u1')).toBe(true);
    // Missing viewer or unknown author fails.
    expect(await service.canViewStatus({ ...base, visibility: 'public' }, null)).toBe(false);
    expect(await service.canViewStatus({ ...base, visibility: 'public' }, '')).toBe(false);
    expect(await service.canViewStatus({ ...base, authorId: 'ghost', visibility: 'public' }, 'u1')).toBe(false);
    // Public visible to any signed-in member.
    expect(await service.canViewStatus({ ...base, visibility: 'public' }, 'u3')).toBe(true);
    // Followers require a follow edge to the author.
    expect(await service.canViewStatus({ ...base, visibility: 'followers' }, 'u3')).toBe(false);
    await db.follows.put({
      id: 'u3_u1',
      followerId: 'u3',
      followingId: 'u1',
      createdAt: now.toISOString(),
    });
    expect(await service.canViewStatus({ ...base, visibility: 'followers' }, 'u3')).toBe(true);
    expect(await service.canViewStatus({ ...base, visibility: 'followers' }, 'u2')).toBe(false);
    // Contacts share a chat.
    expect(await service.canViewStatus({ ...base, visibility: 'contacts' }, 'u2')).toBe(true);
    expect(await service.canViewStatus({ ...base, visibility: 'contacts' }, 'u3')).toBe(false);

    // Blocked pairs never see each other's statuses, even public ones.
    await db.users.put({ ...(await db.users.get('u2')!), blockedUids: ['u1'] });
    expect(await service.canViewStatus({ ...base, visibility: 'public' }, 'u2')).toBe(false);
    expect(await service.canViewStatus({ ...base, visibility: 'contacts' }, 'u2')).toBe(false);
    await db.users.put({ ...(await db.users.get('blocked')!), blockedUids: ['u1'] });
    expect(await service.canViewStatus({ ...base, visibility: 'public' }, 'blocked')).toBe(false);
    // Reverse direction is also blocked.
    await db.users.put({ ...(await db.users.get('u1')!), blockedUids: ['u3'] });
    expect(await service.canViewStatus({ ...base, visibility: 'public' }, 'u3')).toBe(false);
  });

  it('activeStatusesFor filters expiry and visibility, newest first', async () => {
    const now = new Date();
    const recent = new Date(now.getTime() - 60_000);
    const older = new Date(now.getTime() - 120_000);
    await putStatus({ id: 's-public-new', authorId: 'u2', text: 'new', createdAt: recent });
    await putStatus({ id: 's-public-old', authorId: 'u3', text: 'old', createdAt: older });
    await putStatus({
      id: 's-expired',
      authorId: 'u3',
      text: 'gone',
      createdAt: new Date(now.getTime() - STATUS_TTL_MS - 5000),
      expiresAt: new Date(now.getTime() - 1000),
    });
    await putStatus({
      id: 's-exact-expiry',
      authorId: 'u2',
      text: 'edge',
      createdAt: older,
      expiresAt: now,
    });
    await putStatus({
      id: 's-followers-hidden',
      authorId: 'u3',
      text: 'followers only',
      visibility: 'followers',
      createdAt: recent,
    });
    await putStatus({
      id: 's-contacts',
      authorId: 'u2',
      text: 'contacts only',
      visibility: 'contacts',
      createdAt: recent,
    });

    expect(await service.activeStatusesFor('', now)).toEqual([]);
    const u1List = await service.activeStatusesFor('u1', now);
    expect(u1List.map((s) => s.id)).toEqual(['s-contacts', 's-public-new', 's-public-old']);
    // The followed viewer sees the followers-only status.
    await db.follows.put({
      id: 'u1_u3',
      followerId: 'u1',
      followingId: 'u3',
      createdAt: now.toISOString(),
    });
    const u1Following = await service.activeStatusesFor('u1', now);
    expect(u1Following.map((s) => s.id)).toContain('s-followers-hidden');
    // Non-contacts outsider doesn't see contacts-only.
    await putUser({ uid: 'outsider', name: 'Outsider' });
    const outsider = await service.activeStatusesFor('outsider', now);
    expect(outsider.map((s) => s.id)).not.toContain('s-contacts');
    expect(outsider.map((s) => s.id)).not.toContain('s-expired');
    // Live stream matches.
    const stream = await firstValue(service.statusesFor('u1'));
    expect(stream.map((s) => s.id)).toEqual(u1Following.map((s) => s.id));
    expect(await firstValue(service.statusesFor(''))).toEqual([]);
  });

  it('groups statuses own-first, then unviewed, then viewed, oldest to newest per author', async () => {
    // Anchor to the live clock: markViewed below checks real expiry, so seeded
    // statuses must be within their 24h window no matter when the suite runs.
    const now = new Date();
    const t = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000);
    await putStatus({ id: 'own-1', authorId: 'u1', text: 'mine', createdAt: t(30) });
    await putStatus({ id: 'u2-older', authorId: 'u2', text: 'kofi 1', createdAt: t(20) });
    await putStatus({ id: 'u2-newer', authorId: 'u2', text: 'kofi 2', createdAt: t(10) });
    await putStatus({
      id: 'u3-viewed',
      authorId: 'u3',
      text: 'seen',
      createdAt: t(5),
      viewedBy: ['u1'],
    });
    await putStatus({
      id: 'u3-second',
      authorId: 'u3',
      text: 'seen 2',
      createdAt: t(4),
      viewedBy: ['u1'],
    });

    const groups = await service.statusGroupsFor('u1', now);
    expect(groups.map((g) => g.authorId)).toEqual(['u1', 'u2', 'u3']);
    expect(groups[0].hasUnviewed).toBe(false);
    expect(groups[1].hasUnviewed).toBe(true);
    expect(groups[1].name).toBe('Kofi Boateng');
    expect(groups[1].statuses.map((s) => s.id)).toEqual(['u2-older', 'u2-newer']);
    expect(groups[1].latestAt.getTime()).toBe(t(10).getTime());
    expect(groups[2].hasUnviewed).toBe(false);

    // Once u1 views u2's statuses, u3 (more recent) sorts ahead of u2?
    // Both are viewed, so latestAt decides: u3 t(4) > u2 t(10).
    await service.markViewed('u2-older', 'u1');
    await service.markViewed('u2-newer', 'u1');
    const after = await service.statusGroupsFor('u1', now);
    expect(after.map((g) => g.authorId)).toEqual(['u1', 'u3', 'u2']);
    expect(after[2].hasUnviewed).toBe(false);
    expect((await service.getStatus('u2-older'))?.viewedBy).toEqual(['u1']);

    // Stream returns the same grouping.
    const stream = await firstValue(service.statusGroupsStream('u1'));
    expect(stream.map((g) => g.authorId)).toEqual(['u1', 'u3', 'u2']);
  });

  it('markViewed authorizes and respects expiry; own statuses are not self-viewed', async () => {
    const now = new Date();
    await putStatus({
      id: 'pub',
      authorId: 'u2',
      text: 'public',
      createdAt: new Date(now.getTime() - 1000),
    });
    await putStatus({
      id: 'fol',
      authorId: 'u2',
      text: 'followers',
      visibility: 'followers',
      createdAt: new Date(now.getTime() - 1000),
    });
    await putStatus({
      id: 'exp',
      authorId: 'u2',
      text: 'expired',
      createdAt: new Date(now.getTime() - STATUS_TTL_MS - 1000),
      expiresAt: new Date(now.getTime() - 1000),
    });
    await putStatus({
      id: 'own',
      authorId: 'u1',
      text: 'own',
      createdAt: new Date(now.getTime() - 1000),
    });

    await expect(service.markViewed('pub', '')).rejects.toThrow(STATUS_ACCESS_ERROR);
    await expect(service.markViewed('missing', 'u1')).rejects.toThrow('Status not found.');
    await expect(service.markViewed('exp', 'u1')).rejects.toThrow('expired');
    await expect(service.markViewed('fol', 'u3')).rejects.toThrow(STATUS_ACCESS_ERROR);

    await service.markViewed('pub', 'u1');
    await service.markViewed('pub', 'u1');
    expect((await service.getStatus('pub'))?.viewedBy).toEqual(['u1']);

    await service.markViewed('own', 'u1');
    expect((await service.getStatus('own'))?.viewedBy).toEqual([]);

    // Blocked users cannot mark viewed.
    await db.users.put({ ...(await db.users.get('u3')!), blockedUids: ['u2'] });
    await expect(service.markViewed('pub', 'u3')).rejects.toThrow(STATUS_ACCESS_ERROR);
  });

  it('deleteStatus and viewersForStatus are owner-only', async () => {
    const id = await putStatus({
      id: 's1',
      authorId: 'u1',
      text: 'mine',
      createdAt: new Date(),
      viewedBy: ['u2', 'u3', 'ghost'],
    });
    const viewers = await service.viewersForStatus(id, 'u1');
    expect(viewers.map((v) => v.uid)).toEqual(['u2', 'u3', 'ghost']);
    expect(viewers[0].name).toBe('Kofi Boateng');
    expect(viewers[2].name).toBe('EventHub user');
    await expect(service.viewersForStatus(id, 'u2')).rejects.toThrow(STATUS_OWNER_ERROR);
    expect(await service.viewersForStatus('missing', 'u1')).toEqual([]);

    await expect(service.deleteStatus(id, 'u2')).rejects.toThrow(STATUS_OWNER_ERROR);
    expect(await service.getStatus(id)).not.toBeNull();
    await service.deleteStatus(id, 'u1');
    expect(await service.getStatus(id)).toBeNull();
    // Deleting a missing status is idempotent.
    await expect(service.deleteStatus('missing', 'u1')).resolves.toBeUndefined();
  });

  it('remainingMs reports the lifetime left and never goes negative', () => {
    const now = new Date('2026-12-18T12:00:00.000Z');
    expect(
      service.remainingMs({ expiresAt: new Date(now.getTime() + 90_000) }, now),
    ).toBe(90_000);
    expect(
      service.remainingMs({ expiresAt: new Date(now.getTime() - 1) }, now),
    ).toBe(0);
  });

  it('reportService.removeContent deletes reported statuses and soft-deletes messages', async () => {
    const statusId = await putStatus({
      id: 's-report',
      authorId: 'u2',
      text: 'reported',
      createdAt: new Date(),
    });
    const statusReport = await reportService.createReport(
      new Report({
        id: '',
        reporterId: 'u1',
        targetType: 'status',
        targetId: statusId,
        reason: 'spam',
        details: '',
        createdAt: new Date(),
      }),
    );
    await reportService.removeContent(statusReport);
    expect(await service.getStatus(statusId)).toBeNull();
    expect((await db.reports.get(statusReport))?.status).toBe('removed');

    await db.messages.put({
      id: 'm-report',
      chatId: 'c-1',
      senderId: 'u2',
      text: 'bad message',
      timestamp: new Date().toISOString(),
      status: 'sent',
      attachments: [{ id: 'a', name: 'x.png', url: PNG_URL, kind: 'image', mime: 'image/png', size: 1 }],
      deliveredBy: [],
      readBy: [],
    });
    const msgReport = await reportService.createReport(
      new Report({
        id: '',
        reporterId: 'u1',
        targetType: 'message',
        targetId: 'm-report',
        reason: 'harassment',
        details: '',
        createdAt: new Date(),
      }),
    );
    await reportService.removeContent(msgReport);
    const msg = await db.messages.get('m-report');
    expect(msg?.text).toBe('');
    expect(msg?.attachments).toEqual([]);
    expect(msg?.deletedAt).toBeTruthy();
    await reportService.removeContent('missing-report');
  });
});
