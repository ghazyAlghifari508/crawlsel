import { createFileRoute } from "@tanstack/react-router";
import { AdminUserDetailView } from "~/features/admin/components/admin-user-detail-view";
import { loadAdminUserDetail } from "~/features/admin/services/server-fn";
import { Notice } from "~/features/scrape/components/shared/notice";

export const Route = createFileRoute("/admin/users/$userId")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  loader: async ({ context, params }) => {
    if (context.adminAccess.status !== "allowed") return null;
    return loadAdminUserDetail({ data: params.userId });
  },
  component: AdminUserDetailPage,
});

function AdminUserDetailPage() {
  const data = Route.useLoaderData();
  if (!data) {
    return <Notice tone="error">User account was not found.</Notice>;
  }
  return <AdminUserDetailView data={data} />;
}
