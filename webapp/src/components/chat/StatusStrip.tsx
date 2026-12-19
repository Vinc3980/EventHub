import { AddCircle } from 'iconsax-react';
import { Avatar, Skeleton } from '../ui';
import type { StatusAuthorGroup } from '../../services/statusService';

/**
 * Status strip above the conversation list: own avatar with an Add badge plus
 * one ringed avatar per author with active statuses. Unviewed statuses carry a
 * brand gradient ring; viewed ones a muted ring.
 */
export function StatusStrip({
  viewerUid,
  viewerName,
  viewerAvatarUrl,
  groups,
  loading,
  onAddStatus,
  onOpenAuthor,
}: {
  viewerUid: string;
  viewerName: string;
  viewerAvatarUrl: string;
  groups: StatusAuthorGroup[];
  loading: boolean;
  onAddStatus: () => void;
  onOpenAuthor: (authorId: string) => void;
}) {
  const ownGroup = groups.find((group) => group.authorId === viewerUid) ?? null;
  const otherGroups = groups.filter((group) => group.authorId !== viewerUid);
  return (
    <section aria-label="Statuses" className="border-b border-border bg-surface px-3 py-3">
      {loading ? (
        <div className="flex items-center gap-3" aria-busy="true" aria-label="Loading statuses">
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className="flex w-16 flex-col items-center gap-1.5">
              <Skeleton radius="rounded-full" className="h-[52px] w-[52px]" />
              <Skeleton className="h-2.5 w-12" />
            </div>
          ))}
        </div>
      ) : (
        <div className="no-scrollbar flex items-start gap-3 overflow-x-auto">
          <div className="relative flex w-[64px] shrink-0 flex-col items-center">
            <button
              type="button"
              aria-label={ownGroup ? 'View your status' : 'Add status'}
              onClick={ownGroup ? () => onOpenAuthor(viewerUid) : onAddStatus}
              className="relative block h-[54px] w-[54px] shrink-0 rounded-full p-[2px] transition-transform duration-150 active:scale-95"
              style={{
                backgroundImage: ownGroup
                  ? 'linear-gradient(135deg, var(--eh-primary), var(--eh-accent))'
                  : undefined,
              }}
            >
              <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full border-2 border-surface bg-surface">
                <Avatar name={viewerName} url={viewerAvatarUrl} size={46} />
              </span>
              {!ownGroup && (
                <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-surface bg-primary text-white">
                  <AddCircle size={14} variant="Bold" />
                </span>
              )}
            </button>
            {ownGroup && (
              <button
                type="button"
                aria-label="Add status"
                title="Add status"
                onClick={onAddStatus}
                className="absolute bottom-4 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-surface bg-primary text-white transition-transform duration-150 hover:brightness-95 active:scale-95"
              >
                <AddCircle size={14} variant="Bold" />
              </button>
            )}
            <span className="mt-1 w-full truncate text-center text-[11px] font-semibold text-textprimary">
              {ownGroup ? 'Your status' : 'Add status'}
            </span>
          </div>

          {otherGroups.map((group) => (
            <button
              key={group.authorId}
              type="button"
              aria-label={`View ${group.name}'s status`}
              onClick={() => onOpenAuthor(group.authorId)}
              className="flex w-[64px] shrink-0 flex-col items-center rounded-base text-center"
            >
              <span
                className={`block h-[54px] w-[54px] rounded-full p-[2px] ${
                  group.hasUnviewed ? '' : 'border-2 border-border'
                }`}
                style={{
                  backgroundImage: group.hasUnviewed
                    ? 'linear-gradient(135deg, var(--eh-primary), var(--eh-accent))'
                    : undefined,
                }}
              >
                <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full border-2 border-surface bg-surface">
                  <Avatar name={group.name} url={group.avatarUrl} size={46} />
                </span>
              </span>
              <span
                className={`mt-1 w-full truncate text-[11px] ${
                  group.hasUnviewed ? 'font-bold text-textprimary' : 'font-medium text-textmuted'
                }`}
              >
                {group.name.split(' ')[0]}
              </span>
            </button>
          ))}

          {otherGroups.length === 0 && (
            <p className="flex h-[54px] items-center text-caption text-textmuted">
              No active statuses from people you follow yet.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
