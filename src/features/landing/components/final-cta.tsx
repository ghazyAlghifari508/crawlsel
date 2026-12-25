import { Link } from "@tanstack/react-router";
import { DitherField } from "~/components/ui/knowns/blocks/backgrounds/dither-field";
import { PageContainer } from "~/components/ui/page-container";
import { buildSignInSearch } from "~/features/auth/guards";

/**
 * UI-11: the closing brand banner. The Knowns UI Dither Field turns the purple
 * surface into crisp ordered-dither dots that ease toward the pointer and hold
 * a still frame under reduced motion. Its measured clear zone keeps the dots
 * off the headline and the single CTA.
 */
const FINAL_CTA_DITHER_RAMP = [
  "color-mix(in oklab, var(--color-fg) 24%, transparent)",
  "color-mix(in oklab, var(--color-fg) 62%, transparent)",
  "var(--color-fg)",
] as const;

export function FinalCta({ authenticated }: { authenticated: boolean }) {
  return (
    <section className="final-cta" aria-labelledby="final-cta-title">
      <PageContainer>
        <DitherField
          className="final-cta__banner"
          shape="glow"
          color={FINAL_CTA_DITHER_RAMP}
          dot={4}
          matrix={4}
          center={[0.5, 0.5]}
          mask="radial"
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
