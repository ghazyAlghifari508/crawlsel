/**
 * Existing extraction credit costs and monthly policy content. UI-15 keeps
 * this section unchanged while redesigning the primary pricing section above.
 */
export function PricingCreditRules() {
  return (
    <section className="billing-section" aria-labelledby="credit-rules-heading">
      <h2 id="credit-rules-heading" className="type-heading-sm">
        Extraction credit costs &amp; monthly policy
      </h2>
      <div className="billing-rules-grid">
        <div className="billing-card">
          <h3 className="billing-card__title">Credits per workflow</h3>
          <dl className="account-details">
            <div className="account-details__row">
              <dt className="account-details__label">Scrape HTML</dt>
              <dd className="account-details__value">2 credits / extraction</dd>
            </div>
            <div className="account-details__row">
              <dt className="account-details__label">Scrape Images</dt>
              <dd className="account-details__value">3 credits / extraction</dd>
            </div>
            <div className="account-details__row">
              <dt className="account-details__label">Generate DESIGN.md</dt>
              <dd className="account-details__value">
                5 credits / extraction (includes AI synthesis when available)
              </dd>
            </div>
            <div className="account-details__row">
              <dt className="account-details__label">Crawl Website</dt>
              <dd className="account-details__value">
                1 credit / unique completed page (reserves max pages upfront, refunds unused)
              </dd>
            </div>
          </dl>
        </div>

        <div className="billing-card">
          <h3 className="billing-card__title">Billing terms</h3>
          <ul className="billing-policy-list">
            <li>No auto-recurring charges: you initiate renewals manually each month.</li>
            <li>Unused monthly credits expire cleanly at period end (no credit rollover).</li>
            <li>
              Upgrading from Pro to Max activates immediately at Rp129,000 with 3,000 new credits.
            </li>
            <li>
              Downgrading or renewing while active schedules your next period seamlessly at current
              period end.
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
