import {
  ArrowRightIcon,
  CircleNotchIcon,
  ShieldCheckIcon,
  SignOutIcon,
} from "@phosphor-icons/react";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useRef, useState } from "react";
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
    <div className="account-page">
      <header className="account-page__head">
        <h1 className="account-page__title">{copy.auth.account.heading}</h1>
        <p className="account-page__lead">{copy.auth.account.lead}</p>
      </header>

      <div className="account-sections">
        <section className="settings-section" aria-labelledby="account-profile-title">
          <header className="settings-section__head">
            <h2 id="account-profile-title" className="settings-section__title">
              {copy.auth.account.profileTitle}
            </h2>
          </header>
          <dl className="settings-list">
            <div className="settings-list__row">
              <dt>{copy.auth.account.emailLabel}</dt>
              <dd>{account.email}</dd>
            </div>
            <div className="settings-list__row">
              <dt>{copy.auth.account.providerLabel}</dt>
              <dd className="settings-list__provider">
                {account.provider === "google" && account.emailVerified ? (
                  <ShieldCheckIcon size={15} weight="bold" aria-hidden="true" />
                ) : null}
                <span>{providerLabel(account)}</span>
              </dd>
            </div>
            <div className="settings-list__row">
              <dt>{copy.auth.account.createdAtLabel}</dt>
              <dd>
                <time dateTime={account.createdAt}>
                  {new Date(account.createdAt).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}
                </time>
              </dd>
            </div>
          </dl>
          <div className="settings-actions">
            <Link to="/scrape/history" className="button-secondary button--small">
              {copy.auth.account.historyLink}
            </Link>
            <Link to="/scrape" className="button-primary button--small">
              <span>{copy.auth.account.workspaceLink}</span>
              <ArrowRightIcon size={14} weight="bold" aria-hidden="true" />
            </Link>
            {billingData?.isAdmin ? (
              <Link to="/admin" className="button-ghost button--small">
                Admin console
              </Link>
            ) : null}
          </div>
        </section>

        <section className="settings-section" aria-labelledby="account-session-title">
          <div className="settings-section__head settings-section__head--split">
            <div>
              <h2 id="account-session-title" className="settings-section__title">
                {copy.auth.account.sessionTitle}
              </h2>
              <p className="settings-section__lead">{copy.auth.account.sessionBody}</p>
            </div>
            <button
              type="button"
              className="button-secondary button--small"
              disabled={signingOut}
              aria-busy={signingOut}
              onClick={() => void handleSignOut()}
            >
              {signingOut ? (
                <CircleNotchIcon size={15} weight="bold" aria-hidden="true" className="spin" />
              ) : (
                <SignOutIcon size={15} weight="bold" aria-hidden="true" />
              )}
              <span>{signingOut ? copy.navigation.signingOut : copy.navigation.signOut}</span>
            </button>
          </div>
          {signOutError ? (
            <div className="settings-section__notice">
              <Notice tone="error">{signOutError}</Notice>
            </div>
          ) : null}
        </section>

        {billingData ? (
          <AccountBillingSection data={billingData} highlightOrderId={highlightOrderId} />
        ) : null}
      </div>
    </div>
  );
}
