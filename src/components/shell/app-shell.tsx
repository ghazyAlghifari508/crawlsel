import { CircleNotchIcon } from "@phosphor-icons/react";
import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { copy } from "~/config/copy";
import { useSignOutAction } from "~/features/auth/hooks/use-sign-out-action";
import type { SessionIdentity } from "~/features/auth/types";
import type { WorkspaceBillingSnapshot } from "~/features/billing/types";
import { Notice } from "~/features/scrape/components/shared/notice";
import type { ScrapeHistoryItem } from "~/features/scrape/services/read/history";
import { AppHeader } from "./app-header";
import { AppShellResetContext } from "./app-shell-context";
import { AppSidebar } from "./app-sidebar";
import { readSidebarCollapsed, saveSidebarCollapsed } from "./sidebar-preference";

export interface AppShellProps {
  session: SessionIdentity | null;
  billing: WorkspaceBillingSnapshot | null;
  recent: ReadonlyArray<ScrapeHistoryItem>;
  children: ReactNode;
}

function routeTitle(pathname: string): string {
  if (pathname.startsWith("/scrape/history")) return copy.shell.titles.history;
  if (pathname.startsWith("/scrape/") && pathname !== "/scrape/")
    return copy.shell.titles.extraction;
  if (pathname === "/scrape" || pathname === "/scrape/") return copy.shell.titles.extract;
  if (pathname.startsWith("/account")) return copy.shell.titles.account;
  return copy.shell.titles.workspace;
}

function focusableIn(container: HTMLElement): HTMLElement[] {
  const selector =
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (element) => element.getClientRects().length > 0,
  );
}

/** Shared authenticated application frame: sidebar, contextual header, content. */
export function AppShell({ session, billing, recent, children }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const signOut = useSignOutAction();
  const [collapsed, setCollapsed] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [resetVersion, setResetVersion] = useState(0);
  const routeKey = `${location.pathname}${location.searchStr}`;
  const [prevRouteKey, setPrevRouteKey] = useState(routeKey);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);

  if (routeKey !== prevRouteKey) {
    setPrevRouteKey(routeKey);
    if (mobileOpen) setMobileOpen(false);
  }

  useEffect(() => {
    setCollapsed(readSidebarCollapsed());
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setHydrated(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());

    function onEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setMobileOpen(false);
      window.requestAnimationFrame(() => menuButtonRef.current?.focus());
    }

    document.addEventListener("keydown", onEscape);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onEscape);
    };
  }, [mobileOpen]);

  function toggleCollapsed() {
    setCollapsed((current) => {
      const next = !current;
      saveSidebarCollapsed(next);
      return next;
    });
  }

  function closeMobile() {
    setMobileOpen(false);
    window.requestAnimationFrame(() => menuButtonRef.current?.focus());
  }

  function startNewExtraction() {
    setResetVersion((version) => version + 1);
    setMobileOpen(false);
    void navigate({ to: "/scrape", search: {} });
  }

  function handleSidebarKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (!mobileOpen || event.key !== "Tab") return;
    const sidebar = sidebarRef.current;
    if (!sidebar) return;
    const focusable = focusableIn(sidebar);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const effectiveCollapsed = collapsed && !mobileOpen;

  return (
    <div
      className="app-shell"
      data-collapsed={effectiveCollapsed ? "true" : "false"}
      data-mobile-open={mobileOpen ? "true" : "false"}
      data-ready={hydrated ? "true" : "false"}
    >
      <AppSidebar
        session={session}
        billing={billing}
        recent={recent}
        collapsed={effectiveCollapsed}
        mobileOpen={mobileOpen}
        sidebarRef={sidebarRef}
        closeButtonRef={closeButtonRef}
        onToggleCollapse={toggleCollapsed}
        onCloseMobile={closeMobile}
        onNavigate={() => setMobileOpen(false)}
        onNewExtraction={startNewExtraction}
        onSignOut={signOut}
        onKeyDown={handleSidebarKeyDown}
      />
      {mobileOpen ? (
        <div className="app-sidebar-backdrop" aria-hidden="true" onClick={closeMobile} />
      ) : null}
      <div className="app-main">
        <AppHeader
          title={routeTitle(location.pathname)}
          mobileOpen={mobileOpen}
          onOpenMobile={() => setMobileOpen(true)}
          menuButtonRef={menuButtonRef}
        />
        <main id="main-content" tabIndex={-1} className="app-content">
          <AppShellResetContext.Provider value={resetVersion}>
            {children}
          </AppShellResetContext.Provider>
        </main>
      </div>
    </div>
  );
}

/** Initial layout load: one honest status label, no fabricated shell rows. */
export function AppShellPending() {
  return (
    <main id="main-content" tabIndex={-1} className="app-pending" role="status" aria-live="polite">
      <CircleNotchIcon size={18} weight="bold" aria-hidden="true" className="spin" />
      <p>{copy.shell.loading}</p>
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
