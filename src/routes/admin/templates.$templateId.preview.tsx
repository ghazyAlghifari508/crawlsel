import { createFileRoute, Link } from "@tanstack/react-router";
import { AdminPage } from "~/features/admin/components/admin-page";
import { Notice } from "~/features/scrape/components/shared/notice";
import { AdminTemplatePreviewView } from "~/features/templates/components/admin/admin-template-preview-view";
import { loadAdminTemplatePreview } from "~/features/templates/services/admin-server-fn";

export const Route = createFileRoute("/admin/templates/$templateId/preview")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  loader: async ({ context, params }) => {
    if (context.adminAccess.status !== "allowed") return null;
    return loadAdminTemplatePreview({ data: params.templateId });
  },
  component: AdminTemplatePreviewPage,
});

function AdminTemplatePreviewPage() {
  const data = Route.useLoaderData();
  if (!data) {
    return (
      <AdminPage>
        <Notice tone="error" title="Preview unavailable">
          This template may have been deleted or does not exist.
        </Notice>
        <Link to="/admin/templates" className="button-secondary">
          Back to Templates
        </Link>
      </AdminPage>
    );
  }
  return <AdminTemplatePreviewView template={data.template} detail={data.detail} />;
}
