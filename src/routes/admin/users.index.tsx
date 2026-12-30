import { createFileRoute } from "@tanstack/react-router";
import { AdminUsersView } from "~/features/admin/components/admin-users-view";
import { loadAdminUsers } from "~/features/admin/services/server-fn";
import { isPlanId, type PlanId } from "~/features/billing/catalog";

interface AdminUsersSearch {
  search?: string;
  plan?: PlanId;
}

export const Route = createFileRoute("/admin/users/")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  validateSearch: (raw: Record<string, unknown>): AdminUsersSearch => ({
    ...(typeof raw.search === "string" && raw.search.trim().length > 0
      ? { search: raw.search.trim() }
      : {}),
    ...(isPlanId(raw.plan) ? { plan: raw.plan } : {}),
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    if (context.adminAccess.status !== "allowed") return null;
    return loadAdminUsers({ data: deps });
  },
  component: AdminUsersPage,
});

function AdminUsersPage() {
  const search = Route.useSearch();
  const data = Route.useLoaderData();
  if (!data) return null;
  return (
    <AdminUsersView users={data.items} initialSearch={search.search} initialPlan={search.plan} />
  );
}
