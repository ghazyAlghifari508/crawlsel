import { ArrowRightIcon, CircleNotchIcon, SignOutIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Avatar } from "~/components/ui/knowns/avatar";
import { copy } from "~/config/copy";
import type { AuthActionResult } from "~/features/auth/client";
import { useSignOutAction } from "~/features/auth/hooks/use-sign-out-action";
import type { AccountSummary } from "~/features/auth/types";
import { Notice } from "~/features/scrape/components/shared/notice";

export interface AccountViewProps {
  account: AccountSummary;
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

export function AccountView({ account, onSignOut }: AccountViewProps) {
  const defaultSignOut = useSignOutAction();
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

    const result = onSignOut ? await onSignOut() : await defaultSignOut();
    if (!result.ok) {
      signingOutRef.current = false;
      setSigningOut(false);
      setSignOutError(result.error ?? copy.auth.errors.signOutFailed);
      return;
    }
    signingOutRef.current = false;
    setSigningOut(false);
  }

  return (
    <div className="account-page workspace-page">
      <header className="account-page__head">
        <h1 className="account-page__title">{copy.auth.account.heading}</h1>
      </header>

      <div className="account-sections">
        <section className="settings-section" aria-labelledby="account-profile-title">
          <header className="settings-section__head">
            <h2 id="account-profile-title" className="settings-section__title">
              {copy.auth.account.profileTitle}
            </h2>
          </header>
          <div className="settings-profile">
            <Avatar
              label={account.name || account.email}
              src={account.image ?? undefined}
              size="xl"
              shape="circle"
              decorative
            />
            <div>
              <p className="settings-profile__name">
                {account.name || copy.auth.account.emailLabel}
              </p>
              <p className="settings-section__lead">{account.email}</p>
            </div>
          </div>
          <dl className="settings-list">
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
          </div>
        </section>

        <section className="settings-section" aria-labelledby="connected-accounts-heading">
          <h2 id="connected-accounts-heading" className="settings-section__title">
            Connected accounts
          </h2>
          <dl className="settings-list">
            <div className="settings-list__row">
              <dt>{copy.auth.account.providerLabel}</dt>
              <dd className="settings-list__provider">
                {account.provider === "google" ? (
                  <img src="/google-g-logo.png" width={18} height={18} alt="" />
                ) : null}
                <span>{providerLabel(account)}</span>
              </dd>
            </div>
          </dl>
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
      </div>
    </div>
  );
}
