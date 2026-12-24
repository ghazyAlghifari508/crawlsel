import { Aurora } from "~/components/ui/knowns/blocks/backgrounds/aurora";
import { PageContainer } from "~/components/ui/page-container";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import type { ScrapeModeInfo } from "~/features/scrape/types/modes";
import { ExtractionComposer } from "./extraction-composer";
import { HeroHeadline } from "./hero-headline";

const HERO_DESCRIPTION =
  "Explore how websites are built, capture their design systems and assets, and bring real-world references into your next project.";

/**
 * Centered hero over the Knowns UI Aurora. The violet palette matches the
 * Wonder purple brand; the center focus zone keeps the headline, description,
 * and composer on a quiet dark stage, while the top mask fades the sky into
 * the page below.
 */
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
    <Aurora
      palette="violet"
      ridge={false}
      stars
      interactive
      mask="top"
      focus="center"
      intensity={0.9}
      speed={0.8}
      className="landing-hero"
    >
      <section className="landing-hero__content" aria-labelledby="landing-title">
        <PageContainer>
          <div className="landing-hero__inner">
            <HeroHeadline />
            <p className="hero-description">{HERO_DESCRIPTION}</p>
            <ExtractionComposer modes={modes} billing={billing} authenticated={authenticated} />
          </div>
        </PageContainer>
      </section>
    </Aurora>
  );
}
