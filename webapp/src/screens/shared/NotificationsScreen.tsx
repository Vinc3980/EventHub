import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alarm,
  CloseCircle,
  Information,
  Notification,
  NotificationBing,
  Ticket,
  TickCircle,
  Timer1,
  UserAdd,
  Message,
} from 'iconsax-react';
import { useAuth } from '../../app/AuthProvider';
import { useToast } from '../../app/ToastProvider';
import { notificationService, NOTIFICATION_UNAVAILABLE_MESSAGE } from '../../services/notificationService';
import { followService } from '../../services/followService';
import { type Notification as ActivityNotification } from '../../models';
import { Avatar, EmptyState } from '../../components/ui';
import { useIsFollowing, useNotifications, useUserDirectory } from '../../components/SocialData';

function iconForType(type: string) {
  switch (type) {
    case 'booking_confirmed':
      return Ticket;
    case 'booking_cancelled':
      return CloseCircle;
    case 'new_follower':
    case 'new_follow':
      return UserAdd;
    case 'event_update':
    case 'event_invitation':
      return Information;
    case 'event_reminder':
      return Alarm;
    case 'refund_approved':
      return TickCircle;
    case 'refund_denied':
      return CloseCircle;
    case 'waitlist_spot':
    case 'waitlist_spot_available':
      return Timer1;
    case 'new_chat_message':
    case 'message':
      return Message;
    case 'post_like':
    case 'new_comment':
    case 'event_post':
      return Notification;
    default:
      return NotificationBing;
  }
}

function timeLabel(value: Date): string {
  const diff = Date.now() - value.getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return value.toLocaleDateString();
}

function isFollowerNotification(item: ActivityNotification): boolean {
  return item.type === 'new_follower' || item.type === 'new_follow';
}

function actorIdFor(item: ActivityNotification): string {
  return item.actorId || item.targetId || item.referenceId || '';
}

function FollowBackButton({ actorId }: { actorId: string }) {
  const { uid } = useAuth();
  const { error: showError } = useToast();
  const following = useIsFollowing(uid, actorId);
  const [busy, setBusy] = useState(false);

  if (!uid || !actorId || uid === actorId) return null;

  async function toggle() {
    if (!uid) return;
    setBusy(true);
    try {
      await followService.toggleFollow(uid, actorId);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not update follow.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation();
        void toggle();
      }}
      className={`inline-flex h-8 shrink-0 items-center justify-center rounded-md border px-3 text-caption font-semibold transition-colors duration-200 disabled:cursor-not-allowed ${
        following
          ? 'border-border bg-neutralbg text-textmuted'
          : 'border-primary bg-surface text-primary hover:bg-primary-6'
      }`}
    >
      {following ? 'Following' : 'Follow back'}
    </button>
  );
}

export default function NotificationsScreen() {
  const { uid } = useAuth();
  const navigate = useNavigate();
  const { error: showError } = useToast();
  const { data: notifications, error } = useNotifications(uid);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const actorIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of notifications ?? []) {
      const actorId = actorIdFor(item);
      if (actorId) ids.add(actorId);
    }
    return [...ids];
  }, [notifications]);
  const directory = useUserDirectory(actorIds);

  async function markAllRead() {
    if (!uid) return;
    await notificationService.markAllRead(uid);
  }

  async function openNotification(item: ActivityNotification) {
    if (openingId) return;
    setOpeningId(item.id);
    try {
      if (!item.read) await notificationService.markRead(item.id);
      const destination = await notificationService.resolveDestination(item, uid);
      if (!destination.available) {
        showError(destination.message || NOTIFICATION_UNAVAILABLE_MESSAGE);
        return;
      }
      navigate(destination.path);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not open notification.');
    } finally {
      setOpeningId(null);
    }
  }

  if (!uid) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <p className="text-body text-textmuted">Sign in to see notifications.</p>
      </div>
    );
  }

  if (error) {
    return <EmptyState title="Could not load notifications." />;
  }

  if (notifications === undefined) {
    return (
      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface shadow-card" aria-busy="true" aria-label="Loading notifications">
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="flex items-center gap-3 px-4 py-3">
            <span className="h-10 w-10 shrink-0 rounded-full bg-skeleton" />
            <span className="min-w-0 flex-1 space-y-2">
              <span className="block h-4 w-40 bg-skeleton" />
              <span className="block h-3 w-64 max-w-full bg-skeleton" />
            </span>
          </div>
        ))}
      </div>
    );
  }

  const unreadCount = notifications.filter((item) => !item.read).length;

  if (notifications.length === 0) {
    return (
      <div>
        <div className="flex justify-end">
          <button type="button" disabled className="py-1 text-caption font-semibold text-neutral">
            Mark all read
          </button>
        </div>
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <span className="mb-5 flex h-[72px] w-[72px] items-center justify-center rounded-lg bg-skeleton">
            <Notification size={32} className="text-textmuted" />
          </span>
          <h3 className="text-title font-extrabold text-textprimary">No notifications yet</h3>
          <p className="mt-2 whitespace-pre-line text-body text-textmuted">
            {'Updates about your events, posts, and bookings\nwill appear here.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-caption text-textmuted">{unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}</p>
        <button
          type="button"
          onClick={() => void markAllRead()}
          disabled={unreadCount === 0}
          className="py-1 text-caption font-semibold text-primary transition-opacity duration-200 hover:opacity-80 disabled:text-neutral"
        >
          Mark all read
        </button>
      </div>

      <div className="mt-2 overflow-hidden rounded-lg border border-border bg-surface shadow-card">
        {notifications.map((item, index) => {
          const Icon = iconForType(item.type);
          const actorId = actorIdFor(item);
          const actor = actorId ? directory[actorId] : undefined;
          const follower = isFollowerNotification(item);
          const showActor = follower && actorId;

          return (
            <div
              key={item.id}
              className={`animate-fadeup ${index > 0 ? 'border-t border-border' : ''}`}
              style={{ animationDelay: `${Math.min(index * 30, 200)}ms` }}
            >
              <button
                type="button"
                onClick={() => void openNotification(item)}
                className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors duration-200 hover:bg-neutralbg ${
                  item.read ? '' : 'bg-primary-6/25'
                }`}
              >
                {showActor ? (
                  <Avatar name={actor?.name || 'User'} url={actor?.avatarUrl} size={40} />
                ) : (
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                      item.read ? 'bg-neutralbg text-textmuted' : 'bg-primary-10 text-primary'
                    }`}
                  >
                    <Icon size={20} />
                  </span>
                )}

                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-2">
                    <span
                      className={`block min-w-0 truncate text-body text-textprimary ${
                        item.read ? 'font-medium' : 'font-bold'
                      }`}
                    >
                      {item.title}
                    </span>
                    <span className="shrink-0 text-caption text-neutral">{timeLabel(item.createdAt)}</span>
                  </span>
                  <span className="mt-0.5 block line-clamp-2 text-caption text-textmuted">
                    {item.body}
                  </span>
                  {follower && actorId && (
                    <span className="mt-2 flex flex-wrap items-center gap-2">
                      <FollowBackButton actorId={actorId} />
                      <span
                        role="link"
                        tabIndex={0}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!item.read) void notificationService.markRead(item.id);
                          navigate(`/u/${actorId}`);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            if (!item.read) void notificationService.markRead(item.id);
                            navigate(`/u/${actorId}`);
                          }
                        }}
                        className="inline-flex h-8 items-center rounded-md px-2 text-caption font-semibold text-primary hover:bg-primary-6"
                      >
                        View profile
                      </span>
                    </span>
                  )}
                </span>

                {!item.read && (
                  <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="Unread" />
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
