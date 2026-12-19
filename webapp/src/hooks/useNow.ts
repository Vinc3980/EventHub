import { useEffect, useState } from 'react';

/**
 * Current time refreshed on an interval. Used for status expiry filtering,
 * "X minutes ago" labels and relative timestamps without aggressive polling.
 */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}
