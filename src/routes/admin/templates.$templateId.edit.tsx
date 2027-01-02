import { createFileRoute, Link } from "@tanstack/react-router";
import { AdminPage } from "~/features/admin/components/admin-page";
import { Notice } from "~/features/scrape/components/shared/notice";
import { TemplateEditor } from "~/features/templates/components/admin/template-editor";
import { loadAdminTemplateEditor } from "~/features/templates/services/admin-server-fn";

export const Route = createFileRoute("/admin/templates/$templateId/edit")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  loader: async ({ context, params }) => {
    if (context.adminAccess.status !== "allowed") return null;
    return loadAdminTemplateEditor({ data: params.templateId });
  },
  component: AdminEditTemplatePage,
});

function AdminEditTemplatePage() {
  const data = Route.useLoaderData();
  if (!data) {
    return (
      <AdminPage>
        <Notice tone="error" title="Template not found">
          This template may have been deleted or does not exist.
        </Notice>
        <Link to="/admin/templates" className="button-secondary">
          Back to Templates
        </Link>
      </AdminPage>
    );
  }
  return (
    <TemplateEditor
      key={data.template.id}
      mode="edit"
      type={data.template.type}
      initialData={data}
    />
  );
}
