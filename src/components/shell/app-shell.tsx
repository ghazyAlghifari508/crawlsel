import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { BrandLoading } from "~/components/brand/brand-loading";
import {
  SidebarInset,
  SidebarProvider,
  useSidebar,
} from "~/components/ui/knowns/blocks/sidebar/sidebar";
import { copy } from "~/config/copy";
import { useSignOutAction } from "~/features/auth/hooks/use-sign-out-action";
import type { SessionIdentity } from "~/features/auth/types";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import { Notice } from "~/features/scrape/components/shared/notice";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import { AppHeader } from "./app-header";
import {
  AppShellResetContext,
  WORKSPACE_SIDEBAR_MOBILE_BELOW,
  WORKSPACE_SIDEBAR_STORAGE_KEY,
} from "./app-shell-context";
import { AppSidebar } from "./app-sidebar";

export interface AppShellProps {
  session: SessionIdentity;
  isAdmin?: boolean;
  billing: WorkspaceBillingSnapshot | null;
  recent: ReadonlyArray<ScrapeHistoryItem>;
  children: ReactNode;
}

/** Shared authenticated application frame: sidebar, contextual header, content. */
export function AppShell({ session, billing, recent, children, isAdmin }: AppShellProps) {
  return (
    <SidebarProvider
      storageKey={WORKSPACE_SIDEBAR_STORAGE_KEY}
      mobileBelow={WORKSPACE_SIDEBAR_MOBILE_BELOW}
      className="app-shell"
    >
      <AppShellFrame session={session} billing={billing} recent={recent} isAdmin={isAdmin}>
        {children}
      </AppShellFrame>
    </SidebarProvider>
  );
}

function AppShellFrame({ session, billing, recent, children, isAdmin }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const signOut = useSignOutAction();
  const { mobileOpen, setMobileOpen } = useSidebar();
  const [resetVersion, setResetVersion] = useState(0);
  const routeKey = `${location.pathname}${location.searchStr}`;

  useEffect(() => {
    if (routeKey) setMobileOpen(false);
  }, [routeKey, setMobileOpen]);

  function closeMobile() {
    if (mobileOpen) setMobileOpen(false);
  }

  function startNewExtraction() {
    setResetVersion((version) => version + 1);
    closeMobile();
    void navigate({ to: "/scrape", search: {} });
  }

  return (
    <>
      <AppSidebar
        session={session}
        isAdmin={isAdmin}
        billing={billing}
        recent={recent}
        onNavigate={closeMobile}
        onNewExtraction={startNewExtraction}
        onSignOut={signOut}
      />
      <SidebarInset className="app-main">
        <AppHeader />
        <main id="main-content" tabIndex={-1} className="app-content">
          <AppShellResetContext.Provider value={resetVersion}>
            {children}
          </AppShellResetContext.Provider>
        </main>
      </SidebarInset>
    </>
  );
}

/** Initial layout load: neutral branded status, no fabricated shell or private data. */
export function AppShellPending() {
  return (
    <main id="main-content" tabIndex={-1} className="app-pending">
      <BrandLoading label={copy.shell.loading} />
    </main>
  );
}

export function AppShellError({ onRetry }: { onRetry: () => void }) {
  const router = useRouter();
  return (
    <main id="main-content" tabIndex={-1} className="app-pending">
      <Notice tone="error" title={copy.shell.loadErrorTitle}>
        {copy.shell.loadErrorBody}
      </Notice>
      <div className="route-state__actions">
        <button
          type="button"
          className="button-secondary"
          onClick={() => {
            onRetry();
            void router.invalidate();
          }}
        >
          {copy.shell.retry}
        </button>
      </div>
    </main>
  );
}
