import { type RefObject, useEffect, useState } from "react";
import { useLive } from "~/components/ui/knowns/illustrations/use-in-view";

/**
 * Motion gate for a Build Your Own illustration. Mirrors the UI-05 showcase:
 * animation only runs after hydration while the illustration is in view, the
 * page is visible and reduced motion is not requested.
 */
export function useBuildIllustration(ref: RefObject<Element | null>): boolean {
  const { live } = useLive(ref);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  return hydrated && live;
}
