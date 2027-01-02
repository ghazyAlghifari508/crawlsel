import { createFileRoute, Link } from "@tanstack/react-router";
import { AdminPage } from "~/features/admin/components/admin-page";
import { Notice } from "~/features/scrape/components/shared/notice";
import { AdminDesignReviewView } from "~/features/templates/components/admin/admin-design-review-view";
import { loadAdminDesignReviewWorkspace } from "~/features/templates/services/admin-server-fn";

export const Route = createFileRoute("/admin/templates/$templateId/review")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  loader: async ({ context, params }) => {
    if (context.adminAccess.status !== "allowed") return null;
    return loadAdminDesignReviewWorkspace({ data: params.templateId });
  },
  component: AdminDesignReviewPage,
});

function AdminDesignReviewPage() {
  const data = Route.useLoaderData();
  if (!data) {
    return (
      <AdminPage>
        <Notice tone="error" title="Design review unavailable">
          This template was not found or does not use DESIGN.md.
        </Notice>
        <Link to="/admin/templates" className="button-secondary">
          Back to Templates
        </Link>
      </AdminPage>
    );
  }
  return <AdminDesignReviewView key={data.template.id} data={data} />;
}
