import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useLive } from "~/components/ui/knowns/illustrations/use-in-view";
import { PageContainer } from "~/components/ui/page-container";
import { buildSignInSearch } from "~/features/auth/guards";
import {
  FINAL_CTA_FIRST_HOLD_MS,
  FINAL_CTA_LAST_STEP,
  FINAL_CTA_LEFT,
  FINAL_CTA_RIGHT,
  FINAL_CTA_STEP_MS,
} from "./final-cta-data";
import type { InspirationReference } from "./inspiration-data";

/**
 * UI-11: the closing brand banner. The headline and CTA never move; two
 * website layers rotate through a finite carousel and settle. Reduced motion
 * keeps the composed first frame.
 */
export function FinalCta({ authenticated }: { authenticated: boolean }) {
  const bannerRef = useRef<HTMLDivElement>(null);
  const { live, reduced } = useLive(bannerRef);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (reduced) setStep(0);
  }, [reduced]);

  useEffect(() => {
    if (reduced || !live || step >= FINAL_CTA_LAST_STEP) return;
    const delay = step === 0 ? FINAL_CTA_FIRST_HOLD_MS : FINAL_CTA_STEP_MS;
    const timer = window.setTimeout(() => {
      setStep((current) => Math.min(current + 1, FINAL_CTA_LAST_STEP));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [live, reduced, step]);

  return (
    <section className="final-cta" aria-labelledby="final-cta-title">
      <PageContainer>
        <div
          ref={bannerRef}
          className="final-cta__banner"
          data-reduced={reduced ? "true" : "false"}
        >
          <CarouselSide side="left" previews={FINAL_CTA_LEFT} step={reduced ? 0 : step} />
          <CarouselSide side="right" previews={FINAL_CTA_RIGHT} step={reduced ? 0 : step} />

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
        </div>
      </PageContainer>
    </section>
  );
}

function CarouselSide({
  side,
  previews,
  step,
}: {
  side: "left" | "right";
  previews: readonly InspirationReference[];
  step: number;
}) {
  return (
    <div className={`final-cta__side final-cta__side--${side}`} aria-hidden="true">
      {previews.map((preview, index) => {
        const slot = (index - step + previews.length) % previews.length;
        return (
          <div key={preview.id} className="final-cta__layer" data-slot={slot}>
            <img
              src={preview.asset}
              width={preview.assetWidth}
              height={preview.assetHeight}
              alt=""
              loading="lazy"
              decoding="async"
            />
          </div>
        );
      })}
    </div>
  );
}
