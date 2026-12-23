import { Link } from "@tanstack/react-router";
import { buildSignInSearch } from "~/features/auth/guards";
import { formatIdr, getPublicPricingCatalog } from "~/features/billing/catalog";
import { extractionCostLabel } from "~/features/billing/cost-labels";
import { scrapeModeLabel } from "~/features/scrape/types/modes";
import { SCRAPE_MODES } from "~/features/scrape/types/status";

const catalog = getPublicPricingCatalog();

/**
 * Compact plan comparison for the landing page. Commercial values come from
 * the canonical catalog; checkout and detailed terms stay on /pricing.
 */
export function LandingPricing({ authenticated }: { authenticated: boolean }) {
  const plans = catalog.plans;
  return (
    <section className="landing-pricing" aria-labelledby="landing-pricing-title">
      <header className="landing-pricing__head">
        <h2 id="landing-pricing-title" className="section-title">
          Monthly credits, no seat math.
        </h2>
        <p className="section-lead">
          All four extraction modes are included on every plan. Paid plans add monthly credits,
          parallel jobs, and deeper crawls. Renewals are manual: nothing charges you automatically.
        </p>
      </header>

      <div className="landing-pricing__table-wrap">
        <table className="landing-pricing__table">
          <caption className="visually-hidden">Crawlsel plan comparison</caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">Feature</span>
              </th>
              {plans.map((plan) => (
                <th scope="col" key={plan.id}>
                  <span className="landing-pricing__plan">{plan.name}</span>
                  <span className="landing-pricing__tagline">{plan.tagline}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Monthly price</th>
              {plans.map((plan) => (
                <td key={plan.id} className="landing-pricing__price">
                  {formatIdr(plan.monthlyPriceIdr)}
                  <span className="landing-pricing__interval">/month</span>
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">Monthly credits</th>
              {plans.map((plan) => (
                <td key={plan.id}>{plan.monthlyCredits.toLocaleString("en-US")}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">Concurrent jobs</th>
              {plans.map((plan) => (
                <td key={plan.id}>{plan.entitlements.concurrentJobs}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">Pages per crawl</th>
              {plans.map((plan) => (
                <td key={plan.id}>{plan.entitlements.maxPagesPerCrawl}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">Extraction modes</th>
              {plans.map((plan) => (
                <td key={plan.id}>
                  {plan.entitlements.supportedModes.length === SCRAPE_MODES.length
                    ? "All four"
                    : `${plan.entitlements.supportedModes.length} of ${SCRAPE_MODES.length}`}
                </td>
              ))}
            </tr>
            <tr className="landing-pricing__actions">
              <th scope="row">
                <span className="visually-hidden">Choose a plan</span>
              </th>
              {plans.map((plan) => (
                <td key={plan.id}>
                  {plan.id === "free" ? (
                    authenticated ? (
                      <Link to="/scrape" className="button-secondary landing-pricing__cta">
                        Open workspace
                      </Link>
                    ) : (
                      <Link
                        to="/sign-in"
                        search={buildSignInSearch("/scrape")}
                        className="button-secondary landing-pricing__cta"
                      >
                        Start free
                      </Link>
                    )
                  ) : authenticated ? (
                    <Link
                      to="/pricing"
                      className={
                        plan.id === "pro"
                          ? "button-primary landing-pricing__cta"
                          : "button-secondary landing-pricing__cta"
                      }
                    >
                      Choose {plan.name}
                    </Link>
                  ) : (
                    <Link
                      to="/sign-in"
                      search={buildSignInSearch("/pricing")}
                      className={
                        plan.id === "pro"
                          ? "button-primary landing-pricing__cta"
                          : "button-secondary landing-pricing__cta"
                      }
                    >
                      Choose {plan.name}
                    </Link>
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="landing-pricing__foot">
        <p>
          <span className="landing-pricing__foot-label">Extraction cost</span>
          {SCRAPE_MODES.map(
            (mode) => `${scrapeModeLabel(mode)}: ${extractionCostLabel(mode)}`,
          ).join(" · ")}
        </p>
        <Link to="/pricing" className="inline-link">
          Full pricing, credits and checkout
        </Link>
      </div>
    </section>
  );
}
