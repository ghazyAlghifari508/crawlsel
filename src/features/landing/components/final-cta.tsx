import { Link } from "@tanstack/react-router";
import { DitherField } from "~/components/ui/knowns/blocks/backgrounds/dither-field";
import { PageContainer } from "~/components/ui/page-container";
import { buildSignInSearch } from "~/features/auth/guards";

/**
 * UI-13: the closing brand banner. The Knowns UI Dither Field draws ordered
 * cloud banks across the full purple surface, easing toward the pointer and
 * holding a still frame under reduced motion. Its measured clear zone keeps
 * the dots off the headline and the single CTA.
 *
 * The ramp starts at a visible lavender (52% white) instead of the previous
 * near-invisible 24%, and reaches near-white only in the dense banks.
 */
const FINAL_CTA_DITHER_RAMP = [
  "color-mix(in oklab, var(--color-fg) 52%, transparent)",
  "color-mix(in oklab, var(--color-fg) 78%, transparent)",
  "var(--color-fg)",
] as const;

export function FinalCta({ authenticated }: { authenticated: boolean }) {
  return (
    <section className="final-cta" aria-labelledby="final-cta-title">
      <PageContainer width="wide">
        <DitherField
          className="final-cta__banner"
          shape="clouds"
          color={FINAL_CTA_DITHER_RAMP}
          dot={4}
          matrix={4}
          mask="none"
          clear
          follow
          drift
        >
          <div className="final-cta__content">
            <h2 id="final-cta-title" className="final-cta__title">
              <span className="final-cta__line">Your next project</span>
              <span className="final-cta__line">starts with a URL.</span>
            </h2>
            {authenticated ? (
              <Link to="/scrape" className="final-cta__button">
                Start extracting
              </Link>
            ) : (
              <Link
                to="/sign-in"
                search={buildSignInSearch("/scrape")}
                className="final-cta__button"
              >
                Start extracting
              </Link>
            )}
          </div>
        </DitherField>
      </PageContainer>
    </section>
  );
}
