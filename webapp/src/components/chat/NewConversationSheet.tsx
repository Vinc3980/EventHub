import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Message, SearchNormal } from 'iconsax-react';
import { useToast } from '../../app/ToastProvider';
import { chatService, type UserSearchResult } from '../../services/chatService';
import { Avatar, Button, Sheet, Spinner } from '../ui';

/**
 * New conversation sheet with live user search (name or @username). Starts
 * (or reopens) a single direct conversation via `chatService.ensureDirectChat`,
 * which enforces blocking, suspension and message-permission rules.
 */
export function NewConversationSheet({
  open,
  uid,
  onClose,
  onStarted,
}: {
  open: boolean;
  uid: string;
  onClose: () => void;
  onStarted: (chatId: string) => void;
}) {
  const navigate = useNavigate();
  const { error } = useToast();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [startingUid, setStartingUid] = useState<string | null>(null);
  const [searched, setSearched] = useState('');
  const requestRef = useRef(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
      setLoading(false);
      setStartingUid(null);
      setSearched('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const needle = query.trim();
    if (needle.length === 0) {
      setResults([]);
      setLoading(false);
      setSearched('');
      return undefined;
    }
    const request = ++requestRef.current;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void chatService
        .searchUsers(needle, uid)
        .then((rows) => {
          if (request !== requestRef.current) return;
          setResults(rows);
          setSearched(needle);
          setLoading(false);
        })
        .catch(() => {
          if (request !== requestRef.current) return;
          setResults([]);
          setLoading(false);
        });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, query, uid]);

  async function startChat(result: UserSearchResult) {
    if (startingUid !== null) return;
    setStartingUid(result.uid);
    try {
      const chatId = await chatService.ensureDirectChat(uid, result.uid);
      onClose();
      onStarted(chatId);
    } catch (err: unknown) {
      error(err instanceof Error ? err.message : 'You cannot message this account.');
    } finally {
      setStartingUid(null);
    }
  }

  const needle = query.trim();

  return (
    <Sheet open={open} onClose={onClose} title="New message">
      <div className="relative flex items-center">
        <SearchNormal size={18} className="pointer-events-none absolute left-3.5 text-textmuted" />
        <input
          type="search"
          value={query}
          autoFocus
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search people by name or @username"
          aria-label="Search people"
          className="h-11 w-full rounded-base border border-border bg-surface pl-10 pr-3 text-body text-textprimary placeholder:text-textmuted focus:border-primary focus:outline-none"
        />
      </div>

      <div className="mt-3 min-h-[180px]">
        {needle.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-6 text-primary">
              <SearchNormal size={20} />
            </span>
            <p className="text-body font-semibold text-textprimary">Find someone to message</p>
            <p className="max-w-[300px] text-caption text-textmuted">
              Search by name or username to start a private conversation.
            </p>
          </div>
        ) : loading ? (
          <div
            className="flex flex-col items-center justify-center gap-2 py-8"
            role="status"
            aria-label="Searching people"
          >
            <Spinner size={26} />
            <span className="text-caption text-textmuted">Searching people…</span>
          </div>
        ) : results.length === 0 ? (
          <p className="py-8 text-center text-body text-textmuted">
            No one found for &ldquo;{searched || needle}&rdquo;.
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-base border border-border">
            {results.map((result) => (
              <li key={result.uid} className="flex items-center gap-3 bg-surface px-3 py-2.5">
                <Avatar name={result.name} url={result.avatarUrl} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body font-semibold text-textprimary">{result.name}</p>
                  <p className="truncate text-caption text-textmuted">
                    {result.username ? `@${result.username}` : 'EventHub user'}
                    {result.isFollowing ? ' · Following' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`View ${result.name}'s profile`}
                  title="View profile"
                  onClick={() => {
                    onClose();
                    navigate(`/u/${result.uid}`);
                  }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-textmuted hover:bg-primary-6 hover:text-primary"
                >
                  <span className="text-[11px] font-bold">@</span>
                </button>
                <Button
                  size="sm"
                  icon={<Message size={15} />}
                  loading={startingUid === result.uid}
                  onClick={() => void startChat(result)}
                >
                  Message
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
