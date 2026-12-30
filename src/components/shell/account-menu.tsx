import { useNavigate } from "@tanstack/react-router";
import {
  ChevronDown,
  CreditCard,
  History as HistoryIcon,
  LoaderCircle,
  LogOut,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { useRef, useState } from "react";
import { Menu, type MenuItem, type MenuSection } from "~/components/ui/knowns/menu";
import { Tooltip } from "~/components/ui/knowns/tooltip";
import { copy } from "~/config/copy";
import type { AuthActionResult } from "~/features/auth/client";
import type { SessionIdentity } from "~/features/auth/types";

export interface AccountMenuProps {
  session: SessionIdentity;
  isAdmin?: boolean;
  rail: boolean;
  onSignOut: () => Promise<AuthActionResult>;
  onNavigate?: () => void;
}

/** Initials from the email local part: "jane.doe" gives "JD", "designer" gives "D". */
export function accountInitials(email: string): string {
  const local = email.split("@")[0]?.trim() ?? "";
  const parts = local.split(/[._+-]+/).filter(Boolean);
  const letters = parts
    .slice(0, 2)
    .map((part) => [...part][0] ?? "")
    .join("")
    .toUpperCase();
  return letters || local.slice(0, 1).toUpperCase() || "?";
}

export function AccountMenu({
  session,
  rail,
  onSignOut,
  onNavigate,
  isAdmin = false,
}: AccountMenuProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const signingOutRef = useRef(false);
  const initials = accountInitials(session.email);

  async function handleSignOut() {
    if (signingOutRef.current) return;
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

  const items: MenuItem[] = [
    {
      id: "account",
      label: copy.navigation.account,
      icon: <Settings size={16} strokeWidth={1.8} aria-hidden="true" />,
      href: "/settings",
    },
    {
      id: "billing",
      label: copy.navigation.billing,
      icon: <CreditCard size={16} strokeWidth={1.8} aria-hidden="true" />,
      href: "/billing",
    },
    {
      id: "history",
      label: copy.navigation.history,
      icon: <HistoryIcon size={16} strokeWidth={1.8} aria-hidden="true" />,
      href: "/scrape/history",
    },
  ];
  const sections: MenuSection[] = [{ id: "account-links", items }];
  if (isAdmin)
    sections.push({
      id: "admin",
      items: [
        {
          id: "admin",
          label: "Admin console",
          icon: <ShieldCheck size={16} aria-hidden="true" />,
          href: "/admin",
        },
      ],
    });
  sections.push({
    id: "session",
    items: [
      {
        id: "signout",
        label: signingOut ? copy.navigation.signingOut : copy.navigation.signOut,
        icon: signingOut ? (
          <LoaderCircle size={16} strokeWidth={2} aria-hidden="true" className="spin" />
        ) : (
          <LogOut size={16} strokeWidth={1.8} aria-hidden="true" />
        ),
        disabled: signingOut,
        keepOpen: true,
        danger: true,
        textValue: copy.navigation.signOut,
      },
    ],
  });

  const trigger = (
    <button
      type="button"
      className="account-menu__trigger"
      aria-label={`${copy.navigation.accountMenuLabel}: ${session.email}`}
      title={rail ? session.email : undefined}
    >
      <span className="account-menu__avatar" aria-hidden="true">
        {initials}
      </span>
      <span className="account-menu__email">{session.email}</span>
      <ChevronDown className="account-menu__caret" size={14} strokeWidth={2} aria-hidden="true" />
    </button>
  );

  return (
    <div className="account-menu" data-rail={rail ? "true" : undefined}>
      <Tooltip
        content={session.email}
        side="right"
        disabled={!rail || open}
        className="flex w-full"
      >
        <Menu
          aria-label={copy.navigation.accountMenuLabel}
          trigger={trigger}
          items={sections}
          side="top"
          align="start"
          width={240}
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (next) setSignOutError(null);
          }}
          header={
            <div className="account-menu__identity">
              <p className="account-menu__caption">{copy.navigation.signedInAs}</p>
              <p className="account-menu__identity-email">{session.email}</p>
            </div>
          }
          footer={
            signOutError ? (
              <p className="account-menu__error" role="alert">
                {signOutError}
              </p>
            ) : undefined
          }
          className="account-menu__panel"
          onSelect={(item, event) => {
            if (item.id === "account") {
              event.preventDefault();
              setOpen(false);
              onNavigate?.();
              void navigate({ to: "/settings" });
              return;
            }
            if (item.id === "billing") {
              event.preventDefault();
              setOpen(false);
              onNavigate?.();
              void navigate({ to: "/billing" });
              return;
            }
            if (item.id === "history") {
              event.preventDefault();
              setOpen(false);
              onNavigate?.();
              void navigate({ to: "/scrape/history" });
              return;
            }
            if (item.id === "admin") {
              event.preventDefault();
              setOpen(false);
              onNavigate?.();
              void navigate({ to: "/admin" });
              return;
            }
            event.preventDefault();
            void handleSignOut();
          }}
        />
      </Tooltip>
    </div>
  );
}
