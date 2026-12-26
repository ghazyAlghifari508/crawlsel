import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import { ExtractionComposer } from "~/features/landing/components/extraction-composer";
import type { ScrapeModeInfo } from "~/features/scrape/types/modes";
import type { InspirationWebsite } from "../types";

/**
 * The existing landing composer with the reference URL already filled in.
 * It reuses the real workflow handoff: choosing a mode and submitting navigates
 * to the workspace (or sign-in, which returns to the workspace), where the
 * existing URL validation, SSRF protection and credit checks still run.
 */
export function InspirationExtraction({
  website,
  modes,
  billing,
  authenticated,
}: {
  website: InspirationWebsite;
  modes: readonly ScrapeModeInfo[];
  billing: WorkspaceBillingSnapshot | null;
  authenticated: boolean;
}) {
  return (
    <section className="inspiration-extraction" aria-labelledby="inspiration-extraction-title">
      <h2 id="inspiration-extraction-title" className="visually-hidden">
        Extract this website
      </h2>
      <ExtractionComposer
        modes={modes}
        billing={billing}
        authenticated={authenticated}
        initialUrl={website.url}
        idPrefix="inspiration"
      />
    </section>
  );
}
