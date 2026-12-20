import { useEffect, useState } from "react";

/**
 * Re-renders on a fixed interval only while enabled, so an elapsed-time label
 * is honest and the timer stops once the job is terminal.
 */
export function useNow(enabled: boolean, intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [enabled, intervalMs]);
  return now;
}
