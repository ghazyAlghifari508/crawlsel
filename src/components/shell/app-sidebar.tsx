import { Link, useLocation } from "@tanstack/react-router";
import { Compass, History as HistoryIcon, Layers, LogIn, Plus } from "lucide-react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import { BrandLogo } from "~/components/brand/brand-logo";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarNav,
  type SidebarNode,
  useSidebar,
} from "~/components/ui/knowns/blocks/sidebar/sidebar";
import { Tooltip } from "~/components/ui/knowns/tooltip";
import { copy } from "~/config/copy";
import type { AuthActionResult } from "~/features/auth/client";
import { buildSignInSearch } from "~/features/auth/guards";
import type { SessionIdentity } from "~/features/auth/types";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import { AccountMenu } from "./account-menu";
import { AppRecent } from "./app-recent";
import { SidebarPlan } from "./app-sidebar-plan";

const NAV_ITEMS: SidebarNode[] = [
  {
    id: "extract",
    label: copy.shell.extract,
    href: "/scrape",
    icon: <Layers size={16} strokeWidth={1.8} aria-hidden="true" />,
  },
  {
    id: "history",
    label: copy.navigation.history,
    href: "/scrape/history",
    icon: <HistoryIcon size={16} strokeWidth={1.8} aria-hidden="true" />,
  },
  {
    id: "inspiration",
    label: copy.navigation.inspiration,
    href: "/inspiration",
    icon: <Compass size={16} strokeWidth={1.8} aria-hidden="true" />,
  },
];

interface SidebarRouterLinkProps {
  href: string;
  className?: string;
  children?: ReactNode;
  "aria-current"?: "page";
  tabIndex?: number;
  onClick?: () => void;
  "data-kn-sidebar-row"?: string;
  onKeyDown?: (event: ReactKeyboardEvent) => void;
  onFocus?: () => void;
}

function isNavHref(href: string): href is "/scrape" | "/scrape/history" | "/inspiration" {
  return href === "/scrape" || href === "/scrape/history" || href === "/inspiration";
}

function SidebarRouterLink({ href, ...props }: SidebarRouterLinkProps) {
  if (isNavHref(href)) return <Link to={href} {...props} />;
  return <a href={href} {...props} />;
}

/** Route-derived active row, including nested extraction and inspiration routes. */
export function resolveActiveNav(pathname: string): string | undefined {
  if (pathname === "/scrape/history" || pathname.startsWith("/scrape/history/")) return "history";
  if (pathname === "/scrape" || pathname.startsWith("/scrape/")) return "extract";
  if (pathname === "/inspiration" || pathname.startsWith("/inspiration/")) return "inspiration";
  return undefined;
}

export interface AppSidebarProps {
  session: SessionIdentity | null;
  billing: WorkspaceBillingSnapshot | null;
  recent: ReadonlyArray<ScrapeHistoryItem>;
  onNavigate: () => void;
  onNewExtraction: () => void;
  onSignOut: () => Promise<AuthActionResult>;
}

export function AppSidebar({
  session,
  billing,
  recent,
  onNavigate,
  onNewExtraction,
  onSignOut,
}: AppSidebarProps) {
  const location = useLocation();
  const { collapsed, isMobile } = useSidebar();
  const rail = collapsed && !isMobile;
  const active = resolveActiveNav(location.pathname);
  const signInSearch = buildSignInSearch(`${location.pathname}${location.searchStr}`);

  return (
    <Sidebar
      label={copy.shell.sidebarLabel}
      width={256}
      className="app-sidebar-panel border-border bg-[var(--color-bg-elevated)]"
      sheetClassName="app-sidebar-sheet border-border bg-[var(--color-bg-elevated)]"
    >
      <SidebarHeader className="app-sidebar__header">
        <Link
          to="/scrape"
          className="app-sidebar__brand"
          aria-label={copy.shell.workspaceLabel}
          onClick={onNavigate}
        >
          <BrandLogo size={rail ? 20 : 24} showWordmark={!rail} label={rail ? "" : undefined} />
        </Link>
      </SidebarHeader>

      <SidebarContent className="app-sidebar__content">
        <Tooltip
          content={copy.shell.newExtraction}
          side="right"
          disabled={!rail}
          className={rail ? "inline-flex" : "flex w-full"}
        >
          <button
            type="button"
            className={`button-primary app-sidebar__new${rail ? " app-sidebar__new--rail" : ""}`}
            onClick={onNewExtraction}
            aria-label={rail ? copy.shell.newExtraction : undefined}
          >
            <Plus size={16} strokeWidth={2} aria-hidden="true" />
            {rail ? null : <span>{copy.shell.newExtraction}</span>}
          </button>
        </Tooltip>

        <SidebarNav
          items={NAV_ITEMS}
          active={active}
          linkAs={SidebarRouterLink}
          storageKey="app-sidebar:nav"
          label={copy.shell.navigationLabel}
          className="app-sidebar__nav"
          onSelect={onNavigate}
        />

        <AppRecent items={recent} hidden={rail} onNavigate={onNavigate} />
      </SidebarContent>

      <SidebarFooter className="app-sidebar__footer">
        {billing ? (
          <SidebarPlan billing={billing} rail={rail} onNavigate={onNavigate} />
        ) : session && !rail ? (
          <p className="app-plan__unavailable">{copy.shell.creditsUnavailable}</p>
        ) : null}
        {session ? (
          <AccountMenu
            session={session}
            rail={rail}
            onSignOut={onSignOut}
            onNavigate={onNavigate}
          />
        ) : (
          <Tooltip
            content={copy.navigation.signIn}
            side="right"
            disabled={!rail}
            className={rail ? "inline-flex" : "flex w-full"}
          >
            <Link
              to="/sign-in"
              search={signInSearch}
              className={`app-sidebar__signin${rail ? " app-sidebar__signin--rail" : ""}`}
              onClick={onNavigate}
              aria-label={rail ? copy.navigation.signIn : undefined}
            >
              <LogIn size={16} strokeWidth={1.8} aria-hidden="true" />
              {rail ? null : <span>{copy.navigation.signIn}</span>}
            </Link>
          </Tooltip>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
