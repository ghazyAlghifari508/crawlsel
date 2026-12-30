import { Link, useLocation, useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import { BrandLoading } from "~/components/brand/brand-loading";
import { BrandLogo } from "~/components/brand/brand-logo";
import {
  SidebarInset,
  SidebarProvider,
  useSidebar,
} from "~/components/ui/knowns/blocks/sidebar/sidebar";
import type { AdminIdentity } from "~/features/admin/types";
import { useSignOutAction } from "~/features/auth/hooks/use-sign-out-action";
import { Notice } from "~/features/scrape/components/shared/notice";
import { AdminHeader } from "./admin-header";
import { ADMIN_SIDEBAR_MOBILE_BELOW, ADMIN_SIDEBAR_STORAGE_KEY } from "./admin-shell-context";
import { AdminSidebar } from "./admin-sidebar";

/** Standalone 403 restriction outside the public navbar and admin sidebar. */
export function AdminForbiddenView() {
  return (
    <main id="main-content" tabIndex={-1} className="admin-forbidden">
      <div className="admin-forbidden__brand">
        <BrandLogo size={24} showWordmark />
      </div>
      <div className="admin-forbidden__card">
        <Notice tone="error" title="403 — Administrator access required">
          Your signed-in account does not have administrator privileges for this section.
        </Notice>
        <div className="admin-forbidden__actions">
          <Link to="/settings" className="button-secondary">
            Back to Settings
          </Link>
          <Link to="/scrape" className="button-primary">
            Open Workspace
          </Link>
        </div>
      </div>
    </main>
  );
}

/** Dedicated protected administrative shell using the existing Knowns Sidebar. */
export function AdminShell({ admin, children }: { admin: AdminIdentity; children: ReactNode }) {
  return (
    <SidebarProvider
      storageKey={ADMIN_SIDEBAR_STORAGE_KEY}
      mobileBelow={ADMIN_SIDEBAR_MOBILE_BELOW}
      className="admin-shell"
    >
      <AdminShellFrame admin={admin}>{children}</AdminShellFrame>
    </SidebarProvider>
  );
}

function AdminShellFrame({ admin, children }: { admin: AdminIdentity; children: ReactNode }) {
  const location = useLocation();
  const signOut = useSignOutAction();
  const { mobileOpen, setMobileOpen } = useSidebar();
  const routeKey = `${location.pathname}${location.searchStr}`;

  useEffect(() => {
    if (routeKey) setMobileOpen(false);
  }, [routeKey, setMobileOpen]);

  function closeMobile() {
    if (mobileOpen) setMobileOpen(false);
  }

  return (
    <>
      <AdminSidebar admin={admin} onNavigate={closeMobile} onSignOut={signOut} />
      <SidebarInset className="admin-main">
        <AdminHeader />
        <main id="main-content" tabIndex={-1} className="admin-content">
          {children}
        </main>
      </SidebarInset>
    </>
  );
}

export function AdminShellPending() {
  return (
    <main id="main-content" tabIndex={-1} className="admin-pending">
      <BrandLoading label="Loading admin console…" />
    </main>
  );
}

export function AdminShellError({ onRetry }: { onRetry: () => void }) {
  const router = useRouter();
  return (
    <main id="main-content" tabIndex={-1} className="admin-forbidden">
      <div className="admin-forbidden__brand">
        <BrandLogo size={24} showWordmark />
      </div>
      <div className="admin-forbidden__card">
        <Notice tone="error" title="Could not load admin console">
          Something went wrong while loading this administrative view.
        </Notice>
        <div className="admin-forbidden__actions">
          <button
            type="button"
            className="button-secondary"
            onClick={() => {
              onRetry();
              void router.invalidate();
            }}
          >
            Retry
          </button>
          <Link to="/scrape" className="button-ghost">
            Back to workspace
          </Link>
        </div>
      </div>
    </main>
  );
}
