import { ArrowLeftIcon, CircleNotchIcon, GoogleLogoIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Topographic } from "~/components/brand/topographic";
import { PageContainer } from "~/components/ui/page-container";
import { copy } from "~/config/copy";
import { type AuthActionResult, signInWithGoogle } from "~/features/auth/client";
import { Notice } from "~/features/scrape/components/shared/notice";

export interface SignInViewProps {
  googleEnabled: boolean;
  destination: string;
  errorCallbackURL: string;
  initialError?: string | null;
  onSignIn?: () => Promise<AuthActionResult>;
}

export function SignInView({
  googleEnabled,
  destination,
  errorCallbackURL,
  initialError = null,
  onSignIn,
}: SignInViewProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const submittingRef = useRef(false);

  useEffect(() => {
    setError(initialError);
  }, [initialError]);

  async function handleGoogleSignIn() {
    if (!googleEnabled || submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);

    const result = onSignIn
      ? await onSignIn()
      : await signInWithGoogle({
          callbackURL: destination,
          errorCallbackURL,
        });

    if (!result.ok) {
      submittingRef.current = false;
      setSubmitting(false);
      setError(result.error ?? copy.auth.errors.genericSignIn);
      return;
    }

    if (!result.redirecting) {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-page">
      <Topographic />
      <PageContainer>
        <div className="auth-page__frame">
          <div className="auth-card">
            <p className="eyebrow">{copy.auth.signIn.eyebrow}</p>
            <h1 className="type-heading auth-card__title">
              {copy.auth.signIn.headingLead}{" "}
              <em className="type-emphasis">{copy.auth.signIn.headingEmphasis}</em>{" "}
              {copy.auth.signIn.headingTail}
            </h1>
            <p className="type-body auth-card__lead">{copy.auth.signIn.lead}</p>

            {error ? (
              <div className="auth-card__notice">
                <Notice tone="error">{error}</Notice>
              </div>
            ) : null}

            {googleEnabled ? (
              <div className="auth-card__actions">
                <button
                  type="button"
                  className="button-primary auth-card__submit"
                  disabled={submitting}
                  aria-busy={submitting}
                  onClick={() => void handleGoogleSignIn()}
                >
                  {submitting ? (
                    <CircleNotchIcon size={18} weight="bold" aria-hidden="true" className="spin" />
                  ) : (
                    <GoogleLogoIcon size={18} weight="bold" aria-hidden="true" />
                  )}
                  <span>
                    {submitting ? copy.auth.signIn.connecting : copy.auth.signIn.continueWithGoogle}
                  </span>
                </button>
              </div>
            ) : (
              <div className="auth-card__notice">
                <Notice title={copy.auth.signIn.providerUnavailableTitle}>
                  {copy.auth.signIn.providerUnavailableBody}
                </Notice>
              </div>
            )}

            <div className="auth-card__links">
              <Link to="/scrape" className="button-ghost">
                <ArrowLeftIcon size={16} weight="bold" aria-hidden="true" />
                {copy.auth.signIn.backToWorkspace}
              </Link>
              <Link to="/" className="nav-link">
                {copy.auth.signIn.returnHome}
              </Link>
            </div>
          </div>
        </div>
      </PageContainer>
    </section>
  );
}
