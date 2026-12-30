import { createFileRoute } from "@tanstack/react-router";
import { AdminOverviewView } from "~/features/admin/components/admin-overview-view";
import { loadAdminOverview } from "~/features/admin/services/server-fn";

export const Route = createFileRoute("/admin/")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  loader: async ({ context }) => {
    if (context.adminAccess.status !== "allowed") return null;
    return loadAdminOverview();
  },
  component: AdminOverviewPage,
});

function AdminOverviewPage() {
  const data = Route.useLoaderData();
  if (!data) return null;
  return <AdminOverviewView data={data} />;
}
