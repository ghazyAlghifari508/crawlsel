import { createFileRoute, Link } from "@tanstack/react-router";
import { AdminEmptyState, AdminPage } from "~/features/admin/components/admin-page";
import { AdminUserDetailView } from "~/features/admin/components/admin-user-detail-view";
import { loadAdminUserDetail } from "~/features/admin/services/server-fn";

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
    return (
      <AdminPage>
        <div className="admin-panel">
          <AdminEmptyState
            title="Account not found"
            description="This user account does not exist or may have been removed."
            action={
              <Link to="/admin/users" className="button-secondary">
                Back to users
              </Link>
            }
          />
        </div>
      </AdminPage>
    );
  }
  return <AdminUserDetailView data={data} />;
}
