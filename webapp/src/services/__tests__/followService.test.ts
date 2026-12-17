import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/db';
import { resetDatabase } from '../../test/setup';
import { firstValue } from '../../test/helpers';
import { followService } from '../followService';
import { seedIfEmpty } from '../seedService';

describe('followService.suggestions', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('recommends people the user is not following, ranked and limited', async () => {
    await seedIfEmpty();

    const suggestions = await firstValue(followService.suggestions('att-14', 6));

    expect(suggestions).toHaveLength(6);
    expect(suggestions.some((user) => user.uid === 'att-14')).toBe(false);
    // Event owners are boosted (there is no organizer role anymore) — most of
    // the top list should be people who run events.
    const ownerIds = new Set((await db.events.toArray()).map((event) => String(event.ownerId)));
    expect(suggestions.filter((user) => ownerIds.has(user.uid)).length).toBeGreaterThanOrEqual(4);

    const again = await firstValue(followService.suggestions('att-14', 6));
    expect(again.map((user) => user.uid)).toEqual(suggestions.map((user) => user.uid));
  });

  it('excludes people the current user already follows', async () => {
    await seedIfEmpty();

    const before = await firstValue(followService.suggestions('att-14', 12));
    const target = before[0];

    await followService.toggleFollow('att-14', target.uid);

    const after = await firstValue(followService.suggestions('att-14', 12));
    expect(after.some((user) => user.uid === target.uid)).toBe(false);
    expect(await firstValue(followService.followingIds('att-14'))).toContain(target.uid);
  });

  it('never recommends suspended profiles', async () => {
    await seedIfEmpty();

    const candidates = await firstValue(followService.suggestions('att-14', 20));
    const suspended = candidates.find((user) => user.suspended);
    expect(suspended).toBeUndefined();

    const [first] = candidates;
    await db.users.put({ ...(await db.users.get(first.uid))!, uid: first.uid, suspended: true });

    const after = await firstValue(followService.suggestions('att-14', 20));
    expect(after.some((user) => user.uid === first.uid)).toBe(false);
  });

  it('toggleFollow maintains counters and notifies the target', async () => {
    await seedIfEmpty();

    const targetBefore = await db.users.get('org-1');
    const actorBefore = await db.users.get('att-14');
    const targetFollowersBefore = Number(targetBefore?.followers ?? 0);
    const actorFollowingBefore = Number(actorBefore?.following ?? 0);

    const started = await followService.toggleFollow('att-14', 'org-1');
    expect(started).toBe(true);

    const targetAfter = await db.users.get('org-1');
    const actorAfter = await db.users.get('att-14');
    expect(Number(targetAfter?.followers ?? 0)).toBe(targetFollowersBefore + 1);
    expect(Number(actorAfter?.following ?? 0)).toBe(actorFollowingBefore + 1);

    const notes = await db.notifications.where('userId').equals('org-1').toArray();
    expect(notes.some((note) => note.type === 'new_follower')).toBe(true);

    const stopped = await followService.toggleFollow('att-14', 'org-1');
    expect(stopped).toBe(false);
    expect(await firstValue(followService.followingIds('att-14'))).not.toContain('org-1');
  });

  it('prevents self-follow and respects blocked or suspended accounts', async () => {
    await seedIfEmpty();

    // Self-follow is a no-op and never creates an edge.
    expect(await followService.toggleFollow('att-14', 'att-14')).toBe(false);
    expect(await db.follows.get('att-14_att-14')).toBeUndefined();

    // The viewer cannot follow an account that has blocked them.
    const target = (await db.users.get('org-1'))!;
    await db.users.put({ ...target, blockedUids: ['att-14'] });
    await expect(followService.toggleFollow('att-14', 'org-1')).rejects.toThrow(
      'You cannot follow this account.',
    );
    expect(await db.follows.get('att-14_org-1')).toBeUndefined();

    // The viewer must unblock an account before following it.
    await db.users.put({ ...target, blockedUids: [] });
    const actor = (await db.users.get('att-14'))!;
    await db.users.put({ ...actor, blockedUids: ['org-1'] });
    await expect(followService.toggleFollow('att-14', 'org-1')).rejects.toThrow(
      'Unblock this account before following.',
    );
    expect(await db.follows.get('att-14_org-1')).toBeUndefined();

    // Suspended accounts cannot be followed.
    await db.users.put({ ...actor, blockedUids: [] });
    await db.users.put({ ...target, suspended: true });
    await expect(followService.toggleFollow('att-14', 'org-1')).rejects.toThrow(
      'This account is unavailable.',
    );
    expect(await db.follows.get('att-14_org-1')).toBeUndefined();

    // An existing follow can still be removed after a later block.
    await db.users.put({ ...target, suspended: false });
    expect(await followService.toggleFollow('att-14', 'org-1')).toBe(true);
    await db.users.put({ ...target, suspended: false, blockedUids: ['att-14'] });
    expect(await followService.toggleFollow('att-14', 'org-1')).toBe(false);
    expect(await db.follows.get('att-14_org-1')).toBeUndefined();
  });
});
