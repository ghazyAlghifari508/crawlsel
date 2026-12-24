import { PageContainer } from "~/components/ui/page-container";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import type { ScrapeModeInfo } from "~/features/scrape/types/modes";
import { ExtractionComposer } from "./extraction-composer";
import { HeroAurora } from "./hero-aurora";
import { HeroHeadline } from "./hero-headline";

const HERO_DESCRIPTION =
  "Explore how websites are built, capture their design systems and assets, and bring real-world references into your next project.";

/** Centered hero: aurora backdrop, animated headline, positioning lead, and the extraction composer. */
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
      <HeroAurora />
      <PageContainer>
        <div className="landing-hero__inner">
          <HeroHeadline />
          <p className="hero-description">{HERO_DESCRIPTION}</p>
          <ExtractionComposer modes={modes} billing={billing} authenticated={authenticated} />
        </div>
      </PageContainer>
    </section>
  );
}
