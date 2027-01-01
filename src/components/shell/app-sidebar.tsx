import { Link, useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { Compass, History as HistoryIcon, Layers, LayoutTemplate, Plus } from "lucide-react";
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
import type { SessionIdentity } from "~/features/auth/types";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import { DeleteDialog } from "~/features/scrape/components/history/delete-dialog";
import { useDeleteFlow } from "~/features/scrape/components/history/use-delete-flow";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import type { DeleteRequest } from "~/features/scrape/types/history";
import { AccountMenu } from "./account-menu";
import { AppRecent } from "./app-recent";
import { SidebarPlan } from "./app-sidebar-plan";
import { SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_ICON_SIZE, SIDEBAR_WIDTH } from "./sidebar-layout";

const NAV_ITEMS: SidebarNode[] = [
  {
    id: "extract",
    label: copy.shell.extract,
    href: "/scrape",
    icon: <Layers size={SIDEBAR_ICON_SIZE} strokeWidth={1.8} aria-hidden="true" />,
  },
  {
    id: "history",
    label: copy.navigation.history,
    href: "/scrape/history",
    icon: <HistoryIcon size={SIDEBAR_ICON_SIZE} strokeWidth={1.8} aria-hidden="true" />,
  },
  {
    id: "inspiration",
    label: copy.navigation.inspiration,
    href: "/inspiration",
    icon: <Compass size={SIDEBAR_ICON_SIZE} strokeWidth={1.8} aria-hidden="true" />,
  },
  {
    id: "templates",
    label: copy.navigation.templates,
    href: "/templates",
    icon: <LayoutTemplate size={SIDEBAR_ICON_SIZE} strokeWidth={1.8} aria-hidden="true" />,
  },
];

interface SidebarRouterLinkProps {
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

function isNavHref(
  href: string,
): href is "/scrape" | "/scrape/history" | "/inspiration" | "/templates" {
  return (
    href === "/scrape" ||
    href === "/scrape/history" ||
    href === "/inspiration" ||
    href === "/templates"
  );
}

function SidebarRouterLink({ href, ...props }: SidebarRouterLinkProps) {
  if (isNavHref(href)) return <Link to={href} {...props} />;
  return <a href={href} {...props} />;
}

/** Route-derived active row, including nested extraction and template routes. */
export function resolveActiveNav(pathname: string): string | undefined {
  if (pathname === "/scrape/history" || pathname.startsWith("/scrape/history/")) return "history";
  if (pathname === "/scrape" || pathname.startsWith("/scrape/")) return "extract";
  if (pathname === "/inspiration" || pathname.startsWith("/inspiration/")) return "inspiration";
  // The protected template detail lives inside the workspace, so its row lights up.
  if (pathname === "/templates" || pathname.startsWith("/templates/")) return "templates";
  return undefined;
}

/** Extraction id of an open detail route, or null for every other workspace route. */
export function resolveDetailId(pathname: string): string | null {
  const prefix = "/scrape/";
  if (!pathname.startsWith(prefix)) return null;
  const rest = pathname.slice(prefix.length);
  if (!rest || rest === "history" || rest.startsWith("history/")) return null;
  const segment = rest.split("/")[0] ?? "";
  if (!segment) return null;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export interface AppSidebarProps {
  session: SessionIdentity;
  isAdmin?: boolean;
  billing: WorkspaceBillingSnapshot | null;
  recent: ReadonlyArray<ScrapeHistoryItem>;
  onNavigate: () => void;
  onNewExtraction: () => void;
  onSignOut: () => Promise<AuthActionResult>;
}

export function AppSidebar({
  session,
  isAdmin,
  billing,
  recent,
  onNavigate,
  onNewExtraction,
  onSignOut,
}: AppSidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const router = useRouter();
  const { collapsed, isMobile, setMobileOpen } = useSidebar();
  const rail = collapsed && !isMobile;
  const active = resolveActiveNav(location.pathname);
  const openDetailId = resolveDetailId(location.pathname);
  const deletion = useDeleteFlow({
    onUnauthenticated: async () => {
      router.clearCache();
      await router.invalidate();
    },
    onDeleted: async (request: DeleteRequest, result) => {
      if (request.kind !== "single" || result.kind !== "single") return undefined;
      const outcome = result.outcome;
      if (outcome.deleted && openDetailId === request.id) {
        await navigate({ to: "/scrape/history" });
        await router.invalidate();
        return undefined;
      }
      await router.invalidate();
      return outcome.deleted ? undefined : copy.history.deleteOutcomeMissing;
    },
  });

  function handleRecentDelete(request: DeleteRequest) {
    // The mobile sheet is a native modal dialog in the top layer; close it so
    // the shared confirmation dialog can receive focus and paint above the page.
    if (isMobile) setMobileOpen(false);
    deletion.requestDelete(request);
  }

  return (
    <>
      <Sidebar
        label={copy.shell.sidebarLabel}
        width={SIDEBAR_WIDTH}
        collapsedWidth={SIDEBAR_COLLAPSED_WIDTH}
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
            className="flex w-full"
          >
            <button
              type="button"
              className="button-primary app-sidebar__new"
              onClick={onNewExtraction}
              aria-label={rail ? copy.shell.newExtraction : undefined}
            >
              <Plus size={SIDEBAR_ICON_SIZE} strokeWidth={2} aria-hidden="true" />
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

          <AppRecent
            items={recent}
            hidden={rail}
            onNavigate={onNavigate}
            onDelete={handleRecentDelete}
          />
          {deletion.error ? (
            <p className="app-recent__error" role="alert">
              {deletion.error}
            </p>
          ) : null}
        </SidebarContent>

        <SidebarFooter className="app-sidebar__footer">
          {billing ? (
            <SidebarPlan billing={billing} rail={rail} onNavigate={onNavigate} />
          ) : !rail ? (
            <p className="app-plan__unavailable">{copy.shell.creditsUnavailable}</p>
          ) : null}
          <AccountMenu
            session={session}
            isAdmin={isAdmin}
            rail={rail}
            onSignOut={onSignOut}
            onNavigate={onNavigate}
          />
        </SidebarFooter>
      </Sidebar>
      <DeleteDialog
        request={deletion.request}
        deleting={deletion.deleting}
        onCancel={deletion.cancelDelete}
        onConfirm={() => void deletion.confirmDelete()}
      />
    </>
  );
}
