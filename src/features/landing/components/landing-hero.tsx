import { PageContainer } from "~/components/ui/page-container";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import type { ScrapeModeInfo } from "~/features/scrape/types/modes";
import { ExtractionComposer } from "./extraction-composer";
import { HeroHeadline } from "./hero-headline";

/** Centered hero: animated headline, short lead, and the extraction composer. */
export function LandingHero({
  modes,
  billing,
  authenticated,
}: {
  modes: readonly ScrapeModeInfo[];
  billing: WorkspaceBillingSnapshot | null;
  authenticated: boolean;
}) {
  return (
    <section className="landing-hero" aria-labelledby="landing-title">
      <PageContainer>
        <div className="landing-hero__inner">
          <HeroHeadline />
          <p className="landing-hero__lead">
            Get HTML, design specifications, images, and page structure from a single URL.
          </p>
          <ExtractionComposer modes={modes} billing={billing} authenticated={authenticated} />
        </div>
      </PageContainer>
    </section>
  );
}
