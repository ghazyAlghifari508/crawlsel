import { Link, useLocation } from "@tanstack/react-router";
import {
  Activity,
  ArrowLeft,
  ChevronDown,
  CreditCard,
  LayoutDashboard,
  LayoutTemplate,
  LoaderCircle,
  LogOut,
  Users,
} from "lucide-react";
import { type KeyboardEvent as ReactKeyboardEvent, type ReactNode, useRef, useState } from "react";
import { BrandLogo } from "~/components/brand/brand-logo";
import {
  SIDEBAR_COLLAPSED_WIDTH,
  SIDEBAR_ICON_SIZE,
  SIDEBAR_WIDTH,
} from "~/components/shell/sidebar-layout";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarNav,
  type SidebarNode,
  useSidebar,
} from "~/components/ui/knowns/blocks/sidebar/sidebar";
import { Menu, type MenuSection } from "~/components/ui/knowns/menu";
import { Tooltip } from "~/components/ui/knowns/tooltip";
import { copy } from "~/config/copy";
import type { AdminIdentity } from "~/features/admin/types";
import type { AuthActionResult } from "~/features/auth/client";
import { AdminAvatar } from "./admin-avatar";

const ADMIN_NAV_ITEMS: SidebarNode[] = [
  {
    id: "overview",
    label: "Overview",
    href: "/admin",
    icon: <LayoutDashboard size={SIDEBAR_ICON_SIZE} strokeWidth={1.75} aria-hidden="true" />,
  },
  {
    id: "users",
    label: "Users",
    href: "/admin/users",
    icon: <Users size={SIDEBAR_ICON_SIZE} strokeWidth={1.75} aria-hidden="true" />,
  },
  {
    id: "payments",
    label: "Payments",
    href: "/admin/payments",
    icon: <CreditCard size={SIDEBAR_ICON_SIZE} strokeWidth={1.75} aria-hidden="true" />,
  },
  {
    id: "jobs",
    label: "Extraction jobs",
    href: "/admin/jobs",
    icon: <Activity size={SIDEBAR_ICON_SIZE} strokeWidth={1.75} aria-hidden="true" />,
  },
  {
    id: "templates",
    label: "Templates",
    href: "/admin/templates",
    icon: <LayoutTemplate size={SIDEBAR_ICON_SIZE} strokeWidth={1.75} aria-hidden="true" />,
  },
];

type AdminNavHref =
  "/admin" | "/admin/users" | "/admin/payments" | "/admin/jobs" | "/admin/templates";

interface AdminSidebarLinkProps {
  href: string;
  className?: string;
  children?: ReactNode;
  "aria-current"?: "page";
  "aria-label"?: string;
  tabIndex?: number;
  onClick?: () => void;
  "data-kn-sidebar-row"?: string;
  onKeyDown?: (event: ReactKeyboardEvent) => void;
  onFocus?: () => void;
}

function isAdminNavHref(href: string): href is AdminNavHref {
  return (
    href === "/admin" ||
    href === "/admin/users" ||
    href === "/admin/payments" ||
    href === "/admin/jobs" ||
    href === "/admin/templates"
  );
}

function AdminSidebarLink({ href, ...props }: AdminSidebarLinkProps) {
  if (isAdminNavHref(href)) return <Link to={href} {...props} />;
  return <a href={href} {...props} />;
}

/** Route-derived active admin nav item, keeping Users and Templates active on nested routes. */
export function resolveAdminActiveNav(pathname: string): string {
  if (pathname === "/admin/users" || pathname.startsWith("/admin/users/")) return "users";
  if (pathname === "/admin/payments" || pathname.startsWith("/admin/payments/")) return "payments";
  if (pathname === "/admin/jobs" || pathname.startsWith("/admin/jobs/")) return "jobs";
  if (pathname === "/admin/templates" || pathname.startsWith("/admin/templates/")) {
    return "templates";
  }
  return "overview";
}

export interface AdminSidebarProps {
  admin: AdminIdentity;
  onNavigate: () => void;
  onSignOut: () => Promise<AuthActionResult>;
}

export function AdminSidebar({ admin, onNavigate, onSignOut }: AdminSidebarProps) {
  const { pathname } = useLocation();
  const { collapsed, isMobile } = useSidebar();
  const rail = collapsed && !isMobile;
  const active = resolveAdminActiveNav(pathname);

  return (
    <Sidebar
      label="Admin sidebar"
      width={SIDEBAR_WIDTH}
      collapsedWidth={SIDEBAR_COLLAPSED_WIDTH}
      className="admin-sidebar-panel border-border bg-[var(--color-bg-elevated)]"
      sheetClassName="admin-sidebar-sheet border-border bg-[var(--color-bg-elevated)]"
    >
      <SidebarHeader className="admin-sidebar__header">
        <Link
          to="/admin"
          className="admin-sidebar__brand"
          aria-label="Crawlsel Admin overview"
          onClick={onNavigate}
        >
          <BrandLogo size={rail ? 20 : 24} showWordmark={!rail} label={rail ? "" : undefined} />
        </Link>
      </SidebarHeader>

      <SidebarContent className="admin-sidebar__content">
        <SidebarGroup label="Administration" className="admin-sidebar__group">
          <SidebarNav
            items={ADMIN_NAV_ITEMS}
            active={active}
            linkAs={AdminSidebarLink}
            storageKey="admin-sidebar:nav"
            label="Admin navigation"
            className="admin-sidebar__nav"
            onSelect={onNavigate}
          />
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="admin-sidebar__footer">
        <Tooltip content="Back to workspace" side="right" disabled={!rail} className="flex w-full">
          <Link
            to="/scrape"
            className="admin-sidebar__back"
            aria-label={rail ? "Back to workspace" : undefined}
            onClick={onNavigate}
          >
            <ArrowLeft size={SIDEBAR_ICON_SIZE} strokeWidth={1.75} aria-hidden="true" />
            {rail ? null : <span>Back to workspace</span>}
          </Link>
        </Tooltip>

        <AdminAccountFooter
          admin={admin}
          rail={rail}
          onSignOut={onSignOut}
          onNavigate={onNavigate}
        />
      </SidebarFooter>
    </Sidebar>
  );
}

function AdminAccountFooter({
  admin,
  rail,
  onSignOut,
  onNavigate,
}: {
  admin: AdminIdentity;
  rail: boolean;
  onSignOut: () => Promise<AuthActionResult>;
  onNavigate: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const displayName = admin.name.trim() || admin.email;

  async function handleSignOut() {
    if (busyRef.current) return;
    busyRef.current = true;
    setSigningOut(true);
    setSignOutError(null);

    const result = await onSignOut();
    if (!result.ok) {
      busyRef.current = false;
      setSigningOut(false);
      setSignOutError(result.error ?? copy.auth.errors.signOutFailed);
      return;
    }

    busyRef.current = false;
    setSigningOut(false);
    setOpen(false);
    onNavigate();
  }

  const sections: MenuSection[] = [
    {
      id: "session",
      items: [
        {
          id: "signout",
          label: signingOut ? copy.navigation.signingOut : copy.navigation.signOut,
          icon: signingOut ? (
            <LoaderCircle size={16} strokeWidth={2} aria-hidden="true" className="spin" />
          ) : (
            <LogOut size={16} strokeWidth={1.75} aria-hidden="true" />
          ),
          disabled: signingOut,
          keepOpen: true,
          textValue: copy.navigation.signOut,
        },
      ],
    },
  ];

  const trigger = (
    <button
      type="button"
      className="admin-account__trigger sidebar-account-trigger"
      aria-label={`Administrator account menu: ${admin.email}`}
    >
      <AdminAvatar name={admin.name} email={admin.email} image={admin.image} size="sm" />
      <span className="admin-account__copy">
        <span className="admin-account__name">{displayName}</span>
        <span className="admin-account__email">{admin.email}</span>
      </span>
      <ChevronDown
        className="admin-account__caret sidebar-account-trigger__caret"
        size={14}
        strokeWidth={2}
        aria-hidden="true"
      />
    </button>
  );

  return (
    <div className="admin-account" data-rail={rail ? "true" : undefined}>
      <Tooltip
        content={displayName}
        description={admin.email}
        side="right"
        disabled={!rail || open}
        className="flex w-full"
      >
        <Menu
          aria-label="Administrator account menu"
          trigger={trigger}
          items={sections}
          side="top"
          align="start"
          width={SIDEBAR_WIDTH}
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (next) setSignOutError(null);
          }}
          header={
            <div className="admin-account__identity">
              <p className="admin-account__identity-name">{displayName}</p>
              <p className="admin-account__identity-email" title={admin.email}>
                {admin.email}
              </p>
            </div>
          }
          footer={
            signOutError ? (
              <p className="admin-account__error" role="alert">
                {signOutError}
              </p>
            ) : undefined
          }
          className="admin-account__panel sidebar-account-menu__panel"
          onSelect={(_, event) => {
            event.preventDefault();
            void handleSignOut();
          }}
        />
      </Tooltip>
    </div>
  );
}
