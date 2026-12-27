import { useEffect, useState } from "react";

/**
 * Re-renders on a fixed interval only while enabled, used for server-recorded
 * retry cooldown countdowns. Enabling syncs immediately instead of waiting a tick.
 */
export function useNow(enabled: boolean, intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [enabled, intervalMs]);
  return now;
}
