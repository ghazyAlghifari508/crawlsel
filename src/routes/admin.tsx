import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { SiteHeader } from "~/components/shell/site-header";
import { publicConfig } from "~/config/public";
import { AdminForbiddenView, AdminShell } from "~/features/admin/components/admin-shell";
import { loadAdminAccess } from "~/features/admin/services/server-fn";
import { DEFAULT_SIGN_IN_PATH, resolveAuthGuard } from "~/features/auth/guards";

export const Route = createFileRoute("/admin")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  beforeLoad: async ({ context, location }) => {
    const guard = resolveAuthGuard(context.session, {
      nextPath: `${location.pathname}${location.searchStr}`,
      signInPath: DEFAULT_SIGN_IN_PATH,
    });
    if (guard.status === "redirect") {
      throw redirect({ href: guard.to });
    }
    const adminAccess = await loadAdminAccess();
    if (adminAccess.status === "unauthenticated") {
      const retryGuard = resolveAuthGuard(null, {
        nextPath: `${location.pathname}${location.searchStr}`,
        signInPath: DEFAULT_SIGN_IN_PATH,
      });
      throw redirect({
        href: retryGuard.status === "redirect" ? retryGuard.to : DEFAULT_SIGN_IN_PATH,
      });
    }
    return { adminAccess };
  },
  head: () => ({
    meta: [
      { title: `Admin — ${publicConfig.appName}` },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminLayout,
});

function AdminLayout() {
  const { adminAccess, session } = Route.useRouteContext();
  return (
    <>
      <SiteHeader session={session} />
      <main id="main-content" tabIndex={-1}>
        {adminAccess.status !== "allowed" ? (
          <AdminForbiddenView />
        ) : (
          <AdminShell adminEmail={adminAccess.email}>
            <Outlet />
          </AdminShell>
        )}
      </main>
    </>
  );
}
