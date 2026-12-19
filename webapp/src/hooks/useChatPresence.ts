import { useEffect, useRef } from 'react';
import { PRESENCE_HEARTBEAT_MS } from '../lib/constants';
import { chatService } from '../services/chatService';

/**
 * Keeps the signed-in user's presence session row fresh while the app is
 * open. A single low-frequency heartbeat (no polling loops per chat).
 */
export function usePresenceHeartbeat(uid: string | null | undefined): void {
  const wasOnline = useRef<boolean | null>(null);
  useEffect(() => {
    if (!uid) return undefined;
    let cancelled = false;
    const beat = () => {
      if (cancelled) return;
      void chatService.touchPresence(uid).catch(() => undefined);
    };
    beat();
    const timer = window.setInterval(beat, PRESENCE_HEARTBEAT_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') beat();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      void chatService.clearPresence(uid).catch(() => undefined);
    };
  }, [uid]);

  // On reconnect, retry failed outgoing messages and refresh presence once.
  useEffect(() => {
    if (!uid || typeof window === 'undefined') return undefined;
    const onOnline = () => {
      wasOnline.current = true;
      void chatService.touchPresence(uid).catch(() => undefined);
      void chatService.retryPendingMessages(uid).catch(() => undefined);
    };
    const onOffline = () => {
      wasOnline.current = false;
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [uid]);
}
