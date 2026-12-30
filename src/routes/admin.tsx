import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { publicConfig } from "~/config/public";
import {
  AdminForbiddenView,
  AdminShell,
  AdminShellError,
  AdminShellPending,
} from "~/features/admin/components/admin-shell";
import { loadAdminGate } from "~/features/admin/services/server-fn";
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
    const adminAccess = await loadAdminGate();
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
  pendingComponent: AdminShellPending,
  errorComponent: ({ reset }) => <AdminShellError onRetry={reset} />,
  component: AdminLayout,
});

function AdminLayout() {
  const { adminAccess } = Route.useRouteContext();
  if (adminAccess.status !== "allowed") {
    return <AdminForbiddenView />;
  }
  return (
    <AdminShell
      admin={{
        email: adminAccess.email,
        name: adminAccess.name,
        image: adminAccess.image,
      }}
    >
      <Outlet />
    </AdminShell>
  );
}
