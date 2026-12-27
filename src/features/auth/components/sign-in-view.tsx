import { ArrowLeftIcon, CircleNotchIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { BrandLogo } from "~/components/brand/brand-logo";
import { RainField } from "~/components/ui/knowns/blocks/backgrounds/rain-field";
import { copy } from "~/config/copy";
import { publicConfig } from "~/config/public";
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
    <RainField
      color="--color-accent"
      cell={9}
      length={[8, 22]}
      glow={0.7}
      intensity={0.85}
      speed={0.8}
      mask="none"
      focus="center"
      className="auth-shell"
    >
      <main id="main-content" tabIndex={-1} className="auth-shell__main">
        <header className="auth-shell__top">
          <Link to="/" className="auth-back-link">
            <ArrowLeftIcon size={14} weight="bold" aria-hidden="true" />
            <span>{copy.auth.signIn.returnHome}</span>
          </Link>
        </header>

        <section className="auth-card" aria-labelledby="sign-in-title">
          <div className="auth-card__brand">
            <BrandLogo size={44} label={publicConfig.appName} />
          </div>

          <div className="auth-card__copy">
            <h1 id="sign-in-title" className="auth-card__title">
              {copy.auth.signIn.heading}
            </h1>
            <p className="auth-card__lead">{copy.auth.signIn.lead}</p>
          </div>

          {error ? (
            <div className="auth-card__notice">
              <Notice tone="error">{error}</Notice>
            </div>
          ) : null}

          {googleEnabled ? (
            <button
              type="button"
              className="google-button"
              disabled={submitting}
              aria-busy={submitting}
              onClick={() => void handleGoogleSignIn()}
            >
              {submitting ? (
                <CircleNotchIcon
                  size={18}
                  weight="bold"
                  aria-hidden="true"
                  className="spin google-button__spinner"
                />
              ) : (
                <img
                  src="/google-g-logo.png"
                  alt=""
                  width={18}
                  height={18}
                  className="google-button__mark"
                  aria-hidden="true"
                />
              )}
              <span>
                {submitting ? copy.auth.signIn.connecting : copy.auth.signIn.continueWithGoogle}
              </span>
            </button>
          ) : (
            <div className="auth-card__notice">
              <Notice title={copy.auth.signIn.providerUnavailableTitle}>
                {copy.auth.signIn.providerUnavailableBody}
              </Notice>
            </div>
          )}

          <p className="auth-card__security">{copy.auth.signIn.securityNote}</p>
        </section>
      </main>
    </RainField>
  );
}
