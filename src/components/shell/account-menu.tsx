import {
  CaretDownIcon,
  CircleNotchIcon,
  ClockCounterClockwiseIcon,
  CoinsIcon,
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
  variant?: "header" | "sidebar";
  onNavigate?: () => void;
}

function menuItemsIn(container: HTMLElement | null): HTMLElement[] {
  return Array.from(
    container?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [],
  );
}

export function AccountMenu({
  session,
  onSignOut,
  variant = "header",
  onNavigate,
}: AccountMenuProps) {
  const sidebar = variant === "sidebar";
  const initial = session.email.trim().slice(0, 1).toUpperCase() || "?";
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const signingOutRef = useRef(false);
  const focusOnOpenRef = useRef<"first" | "last" | null>(null);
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

  useEffect(() => {
    if (!open || focusOnOpenRef.current === null) return;
    const target = focusOnOpenRef.current;
    focusOnOpenRef.current = null;
    const items = menuItemsIn(containerRef.current);
    items[target === "last" ? items.length - 1 : 0]?.focus();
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
    onNavigate?.();
  }

  function handleMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      return;
    }
    const items = menuItemsIn(containerRef.current);
    if (items.length === 0) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLElement);
    let next = 0;
    if (event.key === "ArrowDown") next = current < 0 ? 0 : (current + 1) % items.length;
    else if (event.key === "ArrowUp")
      next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
    else if (event.key === "End") next = items.length - 1;
    items[next]?.focus();
  }

  return (
    <div
      ref={containerRef}
      className={sidebar ? "account-menu account-menu--sidebar" : "account-menu"}
    >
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
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          setSignOutError(null);
          const target = event.key === "ArrowDown" ? "first" : "last";
          if (open) {
            const items = menuItemsIn(containerRef.current);
            items[target === "last" ? items.length - 1 : 0]?.focus();
            return;
          }
          focusOnOpenRef.current = target;
          setOpen(true);
        }}
      >
        {sidebar ? (
          <span className="account-menu__avatar" aria-hidden="true">
            {initial}
          </span>
        ) : (
          <UserCircleIcon size={18} weight="bold" aria-hidden="true" />
        )}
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
          onKeyDown={handleMenuKeyDown}
        >
          <div className="account-menu__identity">
            <p className="account-menu__caption">{copy.navigation.signedInAs}</p>
            <p className="account-menu__identity-email">{session.email}</p>
          </div>
          <Link
            to="/account"
            role="menuitem"
            className="account-menu__item"
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
          >
            <GearSixIcon size={16} weight="regular" aria-hidden="true" />
            <span>{copy.navigation.account}</span>
          </Link>
          <Link
            to="/account"
            hash="billing"
            role="menuitem"
            className="account-menu__item"
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
          >
            <CoinsIcon size={16} weight="regular" aria-hidden="true" />
            <span>{copy.navigation.billing}</span>
          </Link>
          <Link
            to="/scrape/history"
            role="menuitem"
            className="account-menu__item"
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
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
