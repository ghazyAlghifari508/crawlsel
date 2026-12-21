import {
  CaretDownIcon,
  CircleNotchIcon,
  ClockCounterClockwiseIcon,
  GearSixIcon,
  SignOutIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { copy } from "~/config/copy";
import type { AuthActionResult } from "~/features/auth/client";
import type { SessionIdentity } from "~/features/auth/types";

export interface AccountMenuProps {
  session: SessionIdentity;
  onSignOut: () => Promise<AuthActionResult>;
}

export function AccountMenu({ session, onSignOut }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const signingOutRef = useRef(false);
  const menuId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !containerRef.current?.contains(target)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function handleSignOutClick() {
    if (signingOutRef.current) {
      return;
    }
    signingOutRef.current = true;
    setSigningOut(true);
    setSignOutError(null);

    const result = await onSignOut();
    if (!result.ok) {
      signingOutRef.current = false;
      setSigningOut(false);
      setSignOutError(result.error ?? copy.auth.errors.signOutFailed);
      return;
    }

    signingOutRef.current = false;
    setSigningOut(false);
    setOpen(false);
  }

  return (
    <div ref={containerRef} className="account-menu">
      <button
        ref={triggerRef}
        type="button"
        className="account-menu__trigger"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={menuId}
        aria-label={`${copy.navigation.accountMenuLabel}: ${session.email}`}
        onClick={() => {
          setSignOutError(null);
          setOpen((current) => !current);
        }}
      >
        <UserCircleIcon size={18} weight="bold" aria-hidden="true" />
        <span className="account-menu__email">{session.email}</span>
        <CaretDownIcon
          size={14}
          weight="bold"
          aria-hidden="true"
          className={`account-menu__caret${open ? " account-menu__caret--open" : ""}`}
        />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={copy.navigation.accountMenuLabel}
          className="account-menu__panel"
        >
          <div className="account-menu__identity">
            <p className="account-menu__caption">{copy.navigation.signedInAs}</p>
            <p className="account-menu__identity-email">{session.email}</p>
          </div>
          <Link
            to="/account"
            role="menuitem"
            className="account-menu__item"
            onClick={() => setOpen(false)}
          >
            <GearSixIcon size={16} weight="regular" aria-hidden="true" />
            <span>{copy.navigation.account}</span>
          </Link>
          <Link
            to="/scrape/history"
            role="menuitem"
            className="account-menu__item"
            onClick={() => setOpen(false)}
          >
            <ClockCounterClockwiseIcon size={16} weight="regular" aria-hidden="true" />
            <span>{copy.navigation.history}</span>
          </Link>
          {signOutError ? (
            <p className="account-menu__error" role="alert">
              {signOutError}
            </p>
          ) : null}
          <button
            type="button"
            role="menuitem"
            disabled={signingOut}
            aria-busy={signingOut}
            className="account-menu__item account-menu__signout"
            onClick={() => void handleSignOutClick()}
          >
            {signingOut ? (
              <CircleNotchIcon size={16} weight="bold" aria-hidden="true" className="spin" />
            ) : (
              <SignOutIcon size={16} weight="regular" aria-hidden="true" />
            )}
            <span>{signingOut ? copy.navigation.signingOut : copy.navigation.signOut}</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
