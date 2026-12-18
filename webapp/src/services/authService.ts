import { liveQuery, type Observable, type Table } from 'dexie';
import { db, getSessionUid, setSessionUid } from '../db/db';
import { hashPassword, verifyPassword } from '../lib/crypto';
import { id, nowIso } from '../lib/ids';

async function readDoc(
  table: Table<Record<string, unknown>, string>,
  key: string,
): Promise<Record<string, unknown> | null> {
  const row = await table.get(key);
  return row ? { ...row } : null;
}

export class AuthService {
  get authStateChanges(): Observable<string | null> {
    return liveQuery(() => getSessionUid());
  }

  async currentUid(): Promise<string | null> {
    return getSessionUid();
  }

  async signUpWithEmail({
    email,
    password,
  }: {
    email: string;
    password: string;
  }): Promise<string> {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      throw new AuthException('invalid-email', 'Enter a valid email address.');
    }
    if (password.length < 6) {
      throw new AuthException(
        'weak-password',
        'Password must be at least 6 characters.',
      );
    }
    const rows = await db.auth.toArray();
    const exists = rows.some((row) => (row.email ?? '').toLowerCase() === cleanEmail);
    if (exists) {
      throw new AuthException(
        'email-already-in-use',
        'An account already exists for this email.',
      );
    }
    const uid = id('usr');
    const passwordHash = await hashPassword(password);
    await db.auth.put({ uid, email: cleanEmail, passwordHash });
    await this.ensureUserRow(uid, cleanEmail);
    await setSessionUid(uid);
    return uid;
  }

  async signInWithEmail({
    email,
    password,
  }: {
    email: string;
    password: string;
  }): Promise<string> {
    const cleanEmail = email.trim().toLowerCase();
    const rows = await db.auth.toArray();
    const entry = rows.find((row) => (row.email ?? '').toLowerCase() === cleanEmail);
    if (!entry) {
      throw new AuthException('user-not-found', 'No account found for this email.');
    }
    const matches = await verifyPassword(password, entry.passwordHash);
    if (!matches) {
      throw new AuthException('wrong-password', 'Incorrect password.');
    }
    await this.ensureUserRow(entry.uid, entry.email);
    await setSessionUid(entry.uid);
    return entry.uid;
  }

  async signOut(): Promise<void> {
    await setSessionUid(null);
  }

  /**
   * Accounts always have a profile row: created at sign-up, and backfilled on
   * sign-in for accounts that predate the attendee/organizer role merge.
   */
  private async ensureUserRow(uid: string, email: string): Promise<void> {
    const existing = await db.users.get(uid);
    if (existing) {
      if (typeof existing.username !== 'string' || existing.username.trim() === '') {
        const username = await this.uniqueUsername(email, uid);
        await db.users.put({ ...existing, username });
      }
      return;
    }
    const username = await this.uniqueUsername(email, uid);
    await db.users.put(AuthService.blankUserRow(uid, email, username));
  }

  /** Generates a public handle from an email local-part, uniquified across rows. */
  async uniqueUsername(email: string, uid: string): Promise<string> {
    let base = (email.split('@')[0] ?? 'guest').toLowerCase().replace(/[^a-z0-9._]/g, '');
    base = base.replace(/^[._]+|[._]+$/g, '');
    if (base.length < 3) base = `user${base}`;
    base = base.slice(0, 20);
    const rows = await db.users.toArray();
    const taken = new Set(
      rows
        .filter((row) => String(row.uid ?? '') !== uid)
        .map((row) => String(row.username ?? '').toLowerCase())
        .filter((value) => value.length > 0),
    );
    let candidate = base;
    let suffix = 1;
    while (taken.has(candidate)) {
      candidate = `${base}${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  private static blankUserRow(
    uid: string,
    email: string,
    username = '',
  ): Record<string, unknown> {
    const local = email.split('@')[0] ?? 'Guest';
    return {
      uid,
      name: local,
      username,
      phone: '',
      email,
      roles: ['user'],
      bio: '',
      avatarUrl: '',
      bannerUrl: '',
      profileVisibility: 'public',
      messagePermission: 'everyone',
      followers: 0,
      following: 0,
      savedEventIds: [],
      savedPostIds: [],
      hiddenPostIds: [],
      remindersEnabled: true,
      messageNotifsEnabled: true,
      followerNotifsEnabled: true,
      promoNotifsEnabled: false,
      blockedUids: [],
      savedMomoNumber: '',
      savedMomoNetwork: '',
      createdAt: nowIso(),
    };
  }

  async completeProfile({
    uid,
    name,
    roles = ['user'],
  }: {
    uid: string;
    name: string;
    roles?: string[];
  }): Promise<void> {
    const existing = await db.users.get(uid);
    if (existing) {
      const existingRoles = (existing.roles as string[]) ?? [];
      const mergedRoles = Array.from(new Set([...existingRoles, ...roles]));
      const patch: Record<string, unknown> = { ...existing, name, roles: mergedRoles };
      if (typeof existing.username !== 'string' || existing.username.trim() === '') {
        patch.username = await this.uniqueUsername(String(existing.email ?? ''), uid);
      }
      await db.users.put(patch);
      return;
    }
    const authRow = await db.auth.get(uid);
    const email = authRow?.email ?? '';
    await db.users.put({
      ...AuthService.blankUserRow(uid, email, await this.uniqueUsername(email, uid)),
      name,
      roles: Array.from(new Set(['user', ...roles])),
    });
  }

  async fetchUserProfile(uid: string): Promise<Record<string, unknown> | null> {
    return readDoc(db.users, uid);
  }

  async toggleSaveEvent(uid: string, eventId: string): Promise<string[]> {
    const existing = await db.users.get(uid);
    if (!existing) return [];
    const saved = [...((existing.savedEventIds as string[]) ?? [])];
    const index = saved.indexOf(eventId);
    if (index >= 0) {
      saved.splice(index, 1);
    } else {
      saved.push(eventId);
    }
    await db.users.put({ ...existing, savedEventIds: saved });
    return saved;
  }

  /**
   * Bookmarks/unbookmarks a feed post. Stored on the user row like
   * `savedEventIds`; the array is deduplicated so a double tap cannot create
   * two records.
   */
  async toggleSavePost(uid: string, postId: string): Promise<string[]> {
    const existing = await db.users.get(uid);
    if (!existing) return [];
    const saved = new Set((existing.savedPostIds as string[]) ?? []);
    if (saved.has(postId)) saved.delete(postId);
    else saved.add(postId);
    const next = Array.from(saved);
    await db.users.put({ ...existing, savedPostIds: next });
    return next;
  }

  /** Hides a post from this user's feed (reversible only through storage). */
  async hidePost(uid: string, postId: string): Promise<void> {
    const existing = await db.users.get(uid);
    if (!existing) return;
    const hidden = new Set((existing.hiddenPostIds as string[]) ?? []);
    if (hidden.has(postId)) return;
    hidden.add(postId);
    await db.users.put({ ...existing, hiddenPostIds: Array.from(hidden) });
  }

  async unhidePost(uid: string, postId: string): Promise<void> {
    const existing = await db.users.get(uid);
    if (!existing) return;
    const hidden = ((existing.hiddenPostIds as string[]) ?? []).filter(
      (id) => id !== postId,
    );
    await db.users.put({ ...existing, hiddenPostIds: hidden });
  }

  async updateProfile({
    uid,
    name,
    username,
    phone,
    bio,
    avatarUrl,
    bannerUrl,
    profileVisibility,
    messagePermission,
    ghanaCardNumber,
    residentialAddress,
    digitalAddress,
    landmark,
  }: {
    uid: string;
    name?: string;
    username?: string;
    phone?: string;
    bio?: string;
    avatarUrl?: string;
    bannerUrl?: string;
    profileVisibility?: 'public' | 'followers';
    messagePermission?: 'everyone' | 'followers' | 'nobody';
    ghanaCardNumber?: string;
    residentialAddress?: string;
    digitalAddress?: string;
    landmark?: string;
  }): Promise<void> {
    const existing = await db.users.get(uid);
    if (!existing) return;
    const data: Record<string, unknown> = { ...existing };
    if (name !== undefined) data.name = name;
    if (username !== undefined) {
      const clean = username.trim().replace(/^@/, '').toLowerCase();
      if (!/^[a-z0-9._]{3,24}$/.test(clean)) {
        throw new AuthException(
          'invalid-username',
          'Username must be 3-24 characters using letters, numbers, dots or underscores.',
        );
      }
      const rows = await db.users.toArray();
      const taken = rows.some(
        (row) =>
          String(row.uid ?? '') !== uid &&
          String(row.username ?? '').toLowerCase() === clean,
      );
      if (taken) {
        throw new AuthException('username-taken', 'That username is already taken.');
      }
      data.username = clean;
    }
    if (phone !== undefined) data.phone = phone;
    if (bio !== undefined) data.bio = bio;
    if (avatarUrl !== undefined) data.avatarUrl = avatarUrl;
    if (bannerUrl !== undefined) data.bannerUrl = bannerUrl;
    if (profileVisibility === 'public' || profileVisibility === 'followers') {
      data.profileVisibility = profileVisibility;
    }
    if (
      messagePermission === 'everyone' ||
      messagePermission === 'followers' ||
      messagePermission === 'nobody'
    ) {
      data.messagePermission = messagePermission;
    }
    if (ghanaCardNumber !== undefined) data.ghanaCardNumber = ghanaCardNumber.trim();
    if (residentialAddress !== undefined) data.residentialAddress = residentialAddress.trim();
    if (digitalAddress !== undefined) data.digitalAddress = digitalAddress.trim();
    if (landmark !== undefined) data.landmark = landmark.trim();
    await db.users.put(data);
  }

  async setRemindersEnabled(uid: string, enabled: boolean): Promise<void> {
    const existing = await db.users.get(uid);
    if (!existing) return;
    await db.users.put({ ...existing, remindersEnabled: enabled });
  }

  static readonly notificationPrefKeys: ReadonlySet<string> = new Set([
    'messageNotifsEnabled',
    'followerNotifsEnabled',
    'promoNotifsEnabled',
  ]);

  async setNotificationPref(uid: string, key: string, value: boolean): Promise<void> {
    if (!AuthService.notificationPrefKeys.has(key)) return;
    const existing = await db.users.get(uid);
    if (!existing) return;
    await db.users.put({ ...existing, [key]: value });
  }

  async blockUser(uid: string, targetUid: string): Promise<string[]> {
    const existing = await db.users.get(uid);
    if (!existing || targetUid.length === 0) return [];
    const blocked = [...((existing.blockedUids as string[]) ?? [])];
    if (!blocked.includes(targetUid)) blocked.push(targetUid);
    await db.users.put({ ...existing, blockedUids: blocked });
    return blocked;
  }

  async unblockUser(uid: string, targetUid: string): Promise<string[]> {
    const existing = await db.users.get(uid);
    if (!existing) return [];
    const blocked = [...((existing.blockedUids as string[]) ?? [])];
    const index = blocked.indexOf(targetUid);
    if (index >= 0) blocked.splice(index, 1);
    await db.users.put({ ...existing, blockedUids: blocked });
    return blocked;
  }

  async hasBlocked(uid: string, targetUid: string): Promise<boolean> {
    const existing = await db.users.get(uid);
    if (!existing) return false;
    const blocked = [...((existing.blockedUids as string[]) ?? [])];
    return blocked.includes(targetUid);
  }

  async setSavedMomo(
    uid: string,
    options: { number: string; network: string },
  ): Promise<void> {
    const existing = await db.users.get(uid);
    if (!existing) return;
    await db.users.put({
      ...existing,
      savedMomoNumber: options.number,
      savedMomoNetwork: options.network,
    });
  }

  async changePassword({
    uid,
    currentPassword,
    newPassword,
  }: {
    uid: string;
    currentPassword: string;
    newPassword: string;
  }): Promise<void> {
    const entry = await db.auth.get(uid);
    if (!entry) {
      throw new AuthException(
        'user-not-found',
        'No account found for this user.',
      );
    }
    const matches = await verifyPassword(currentPassword, entry.passwordHash);
    if (!matches) {
      throw new AuthException('wrong-password', 'Current password is incorrect.');
    }
    if (newPassword.length < 6) {
      throw new AuthException(
        'weak-password',
        'Password must be at least 6 characters.',
      );
    }
    await db.auth.put({ ...entry, passwordHash: await hashPassword(newPassword) });
  }

  static friendlyMessage(error: unknown): string {
    if (error instanceof AuthException) {
      return error.message;
    }
    return 'Something went wrong. Please try again.';
  }
}

export class AuthException extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'AuthException';
    this.code = code;
  }

  toString(): string {
    return this.message;
  }
}


export const authService = new AuthService();

