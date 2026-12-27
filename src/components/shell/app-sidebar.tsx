import {
  ClockCounterClockwiseIcon,
  CompassIcon,
  PlusIcon,
  SidebarSimpleIcon,
  SignInIcon,
  StackSimpleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { Link, useLocation } from "@tanstack/react-router";
import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { BrandLogo } from "~/components/brand/brand-logo";
import { copy } from "~/config/copy";
import type { AuthActionResult } from "~/features/auth/client";
import { buildSignInSearch } from "~/features/auth/guards";
import type { SessionIdentity } from "~/features/auth/types";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import { AccountMenu } from "./account-menu";
import { AppRecent } from "./app-recent";
import { SidebarPlan } from "./app-sidebar-plan";

interface SidebarNavLinkProps {
  to: "/scrape" | "/scrape/history" | "/inspiration";
  label: string;
  icon: ReactNode;
  exact?: boolean;
  collapsed: boolean;
  onNavigate: () => void;
}

function SidebarNavLink({
  to,
  label,
  icon,
  exact = false,
  collapsed,
  onNavigate,
}: SidebarNavLinkProps) {
  return (
    <Link
      to={to}
      className="app-sidebar__nav-link"
      activeOptions={exact ? { exact: true, includeSearch: false } : undefined}
      activeProps={{ "aria-current": "page" }}
      title={collapsed ? label : undefined}
      onClick={onNavigate}
    >
      <span className="app-sidebar__nav-icon">{icon}</span>
      <span className="app-sidebar__label">{label}</span>
    </Link>
  );
}

export interface AppSidebarProps {
  session: SessionIdentity | null;
  billing: WorkspaceBillingSnapshot | null;
  recent: ReadonlyArray<ScrapeHistoryItem>;
  collapsed: boolean;
  mobileOpen: boolean;
  sidebarRef: RefObject<HTMLElement | null>;
  closeButtonRef: RefObject<HTMLButtonElement | null>;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onNavigate: () => void;
  onNewExtraction: () => void;
  onSignOut: () => Promise<AuthActionResult>;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

export function AppSidebar({
  session,
  billing,
  recent,
  collapsed,
  mobileOpen,
  sidebarRef,
  closeButtonRef,
  onToggleCollapse,
  onCloseMobile,
  onNavigate,
  onNewExtraction,
  onSignOut,
  onKeyDown,
}: AppSidebarProps) {
  const location = useLocation();
  const signInSearch = buildSignInSearch(`${location.pathname}${location.searchStr}`);
  const collapseLabel = collapsed ? copy.shell.expandSidebar : copy.shell.collapseSidebar;

  return (
    <aside
      ref={sidebarRef}
      id="app-sidebar"
      className="app-sidebar"
      data-collapsed={collapsed ? "true" : "false"}
      data-mobile-open={mobileOpen ? "true" : "false"}
      aria-label={copy.shell.sidebarLabel}
      onKeyDown={onKeyDown}
    >
      <div className="app-sidebar__head">
        <Link
          to="/scrape"
          className="app-sidebar__brand"
          aria-label={copy.shell.workspaceLabel}
          onClick={onNavigate}
        >
          <BrandLogo size={collapsed ? 20 : 24} showWordmark={!collapsed} />
        </Link>
        <button
          type="button"
          className="app-sidebar__collapse"
          aria-label={collapseLabel}
          aria-controls="app-sidebar"
          aria-expanded={!collapsed}
          title={collapseLabel}
          onClick={onToggleCollapse}
        >
          <SidebarSimpleIcon
            size={18}
            weight="bold"
            aria-hidden="true"
            className={
              collapsed
                ? "app-sidebar__collapse-icon app-sidebar__collapse-icon--collapsed"
                : "app-sidebar__collapse-icon"
            }
          />
        </button>
        <button
          ref={closeButtonRef}
          type="button"
          className="app-sidebar__close"
          aria-label={copy.shell.closeNavigation}
          onClick={onCloseMobile}
        >
          <XIcon size={18} weight="bold" aria-hidden="true" />
        </button>
      </div>

      <div className="app-sidebar__scroll">
        <button
          type="button"
          className="button-primary app-sidebar__new"
          title={collapsed ? copy.shell.newExtraction : undefined}
          onClick={onNewExtraction}
        >
          <PlusIcon size={16} weight="bold" aria-hidden="true" />
          <span className="app-sidebar__label">{copy.shell.newExtraction}</span>
        </button>

        <nav className="app-sidebar__nav" aria-label={copy.shell.navigationLabel}>
          <SidebarNavLink
            to="/scrape"
            label={copy.shell.extract}
            icon={<StackSimpleIcon size={18} weight="regular" aria-hidden="true" />}
            exact
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <SidebarNavLink
            to="/scrape/history"
            label={copy.navigation.history}
            icon={<ClockCounterClockwiseIcon size={18} weight="regular" aria-hidden="true" />}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <SidebarNavLink
            to="/inspiration"
            label={copy.navigation.inspiration}
            icon={<CompassIcon size={18} weight="regular" aria-hidden="true" />}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        </nav>

        <AppRecent items={recent} collapsed={collapsed} onNavigate={onNavigate} />
      </div>

      <div className="app-sidebar__footer">
        {billing ? (
          <SidebarPlan billing={billing} collapsed={collapsed} onNavigate={onNavigate} />
        ) : null}
        {session ? (
          <AccountMenu
            session={session}
            onSignOut={onSignOut}
            variant="sidebar"
            onNavigate={onNavigate}
          />
        ) : (
          <Link
            to="/sign-in"
            search={signInSearch}
            className="app-sidebar__signin"
            title={collapsed ? copy.navigation.signIn : undefined}
            onClick={onNavigate}
          >
            <SignInIcon size={16} weight="regular" aria-hidden="true" />
            <span className="app-sidebar__label">{copy.navigation.signIn}</span>
          </Link>
        )}
      </div>
    </aside>
  );
}
