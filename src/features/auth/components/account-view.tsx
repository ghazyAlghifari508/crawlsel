import {
  ArrowRightIcon,
  CircleNotchIcon,
  ShieldCheckIcon,
  SignOutIcon,
} from "@phosphor-icons/react";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { PageContainer } from "~/components/ui/page-container";
import { copy } from "~/config/copy";
import { type AuthActionResult, signOutAccount } from "~/features/auth/client";
import type { AccountSummary } from "~/features/auth/types";
import { AccountBillingSection } from "~/features/billing/components/account-billing-section";
import type { AccountBillingData } from "~/features/billing/types";
import { Notice } from "~/features/scrape/components/shared/notice";

export interface AccountViewProps {
  account: AccountSummary;
  billingData?: AccountBillingData | null;
  highlightOrderId?: string | null;
  onSignOut?: () => Promise<AuthActionResult>;
}

function providerLabel(account: AccountSummary): string {
  if (account.provider === "google") {
    return account.emailVerified
      ? copy.auth.account.providerGoogleVerified
      : copy.auth.account.providerGoogleUnverified;
  }
  return copy.auth.account.providerUnknown;
}

export function AccountView({
  account,
  billingData = null,
  highlightOrderId = null,
  onSignOut,
}: AccountViewProps) {
  const navigate = useNavigate();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const signingOutRef = useRef(false);

  async function handleSignOut() {
    if (signingOutRef.current) {
      return;
    }
    signingOutRef.current = true;
    setSigningOut(true);
    setSignOutError(null);

    if (onSignOut) {
      const result = await onSignOut();
      if (!result.ok) {
        signingOutRef.current = false;
        setSigningOut(false);
        setSignOutError(result.error ?? copy.auth.errors.signOutFailed);
        return;
      }
      signingOutRef.current = false;
      setSigningOut(false);
      return;
    }

    const result = await signOutAccount();
    if (!result.ok) {
      signingOutRef.current = false;
      setSigningOut(false);
      setSignOutError(result.error ?? copy.auth.errors.signOutFailed);
      return;
    }

    router.clearCache();
    await router.invalidate();
    await navigate({ to: "/" });
  }

  return (
    <section className="account-page">
      <PageContainer>
        <div className="account-page__intro">
          <p className="eyebrow">{copy.auth.account.eyebrow}</p>
          <h1 className="type-heading-lg">
            {copy.auth.account.headingLead}{" "}
            <em className="type-emphasis">{copy.auth.account.headingEmphasis}</em>{" "}
            {copy.auth.account.headingTail}
          </h1>
          <p className="type-body account-page__lead">{copy.auth.account.lead}</p>
        </div>

        <div className="account-grid">
          <section className="account-card" aria-label="Account profile">
            <dl className="account-details">
              <div className="account-details__row">
                <dt className="account-details__label">{copy.auth.account.emailLabel}</dt>
                <dd className="account-details__value">{account.email}</dd>
              </div>
              <div className="account-details__row">
                <dt className="account-details__label">{copy.auth.account.providerLabel}</dt>
                <dd className="account-details__value account-details__provider">
                  {account.provider === "google" && account.emailVerified ? (
                    <ShieldCheckIcon size={16} weight="bold" aria-hidden="true" />
                  ) : null}
                  <span>{providerLabel(account)}</span>
                </dd>
              </div>
              <div className="account-details__row">
                <dt className="account-details__label">{copy.auth.account.createdAtLabel}</dt>
                <dd className="account-details__value">
                  <time dateTime={account.createdAt}>
                    {new Date(account.createdAt).toLocaleDateString()}
                  </time>
                </dd>
              </div>
            </dl>
            <div className="account-card__actions">
              <Link to="/scrape/history" className="button-secondary">
                {copy.auth.account.historyLink}
              </Link>
              <Link to="/scrape" className="button-primary">
                <span>{copy.auth.account.workspaceLink}</span>
                <ArrowRightIcon size={16} weight="bold" aria-hidden="true" />
              </Link>
              {billingData?.isAdmin ? (
                <Link to="/admin" className="button-ghost">
                  Admin console
                </Link>
              ) : null}
            </div>
          </section>

          <section className="account-session" aria-labelledby="account-session-title">
            <h2 id="account-session-title" className="account-session__title">
              {copy.auth.account.sessionTitle}
            </h2>
            <p className="account-session__body">{copy.auth.account.sessionBody}</p>
            {signOutError ? (
              <div className="account-session__notice">
                <Notice tone="error">{signOutError}</Notice>
              </div>
            ) : null}
            <button
              type="button"
              className="button-secondary"
              disabled={signingOut}
              aria-busy={signingOut}
              onClick={() => void handleSignOut()}
            >
              {signingOut ? (
                <CircleNotchIcon size={16} weight="bold" aria-hidden="true" className="spin" />
              ) : (
                <SignOutIcon size={16} weight="bold" aria-hidden="true" />
              )}
              <span>{signingOut ? copy.navigation.signingOut : copy.navigation.signOut}</span>
            </button>
          </section>
        </div>

        {billingData ? (
          <AccountBillingSection data={billingData} highlightOrderId={highlightOrderId} />
        ) : null}
      </PageContainer>
    </section>
  );
}
