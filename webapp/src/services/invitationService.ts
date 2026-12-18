import { db } from '../db/db';
import { notificationService } from './notificationService';

export class InvitationService {
  /**
   * Writes structured `event_invitation` notifications for an event's
   * followers (or an explicit recipient list) without duplicating recipients.
   */
  async notifyFollowers(
    eventId: string,
    opts: {
      actorId?: string;
      recipientIds?: string[];
      message?: string;
    } = {},
  ): Promise<number> {
    const event = await db.events.get(eventId);
    if (!event) return 0;
    const eventTitle = typeof event.title === 'string' && event.title.trim().length > 0
      ? event.title
      : 'Event';
    const actorId =
      opts.actorId ?? (typeof event.ownerId === 'string' ? event.ownerId : '');
    let recipients: string[];
    if (opts.recipientIds) {
      recipients = opts.recipientIds;
    } else {
      recipients = [];
      if (actorId.length > 0) {
        const follows = await db.follows.toArray();
        for (const row of follows) {
          if (row.followingId === actorId && typeof row.followerId === 'string') {
            recipients.push(row.followerId);
          }
        }
      }
    }
    const unique = [...new Set(recipients.filter((id) => id && id !== actorId))];
    const body =
      opts.message && opts.message.trim().length > 0
        ? opts.message.trim()
        : `You're invited to ${eventTitle}.`;
    let sent = 0;
    for (const uid of unique) {
      const user = await db.users.get(uid);
      if (!user) continue;
      if (user.followerNotifsEnabled === false) continue;
      await notificationService.saveLocal({
        uid,
        type: 'event_invitation',
        title: `You're invited: ${eventTitle}`,
        body,
        actorId: actorId || undefined,
        targetType: 'event',
        targetId: eventId,
        eventId,
        referenceId: eventId,
      });
      sent++;
    }
    return sent;
  }

  async sendBulkSmsInvites(params: {
    eventId: string;
    phoneNumbers: string[];
  }): Promise<void> {
    // SIMULATED
    console.log(
      `SMS invites need a real SMS gateway (Hubtel / Africa's Talking) wired server-side before use. SIMULATED send to ${params.phoneNumbers.join(
        ', ',
      )} for event ${params.eventId}`,
    );
  }

  generateRsvpLink(eventId: string): string {
    return `https://eventhub.app/r/event/${eventId}`;
  }
}

export const invitationService = new InvitationService();
