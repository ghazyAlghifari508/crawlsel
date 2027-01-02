import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { AdminEmptyState, AdminPage } from "~/features/admin/components/admin-page";
import { TemplateCreationProgressView } from "~/features/templates/components/admin/template-creation-progress-view";
import { loadAdminTemplateCreationIntent } from "~/features/templates/services/admin-server-fn";

export const Route = createFileRoute("/admin/templates/creating/$intentId")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  loader: async ({ context, params }) => {
    if (context.adminAccess.status !== "allowed") return null;
    return loadAdminTemplateCreationIntent({ data: params.intentId });
  },
  component: AdminTemplateCreatingPage,
});

function AdminTemplateCreatingPage() {
  const intent = Route.useLoaderData();
  if (!intent) {
    return (
      <AdminPage>
        <AdminEmptyState
          title="Operation not found"
          description="This template creation operation does not exist or is not accessible."
          action={
            <Link to="/admin/templates" className="button-secondary">
              <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
              Back to templates
            </Link>
          }
        />
      </AdminPage>
    );
  }
  return <TemplateCreationProgressView initialIntent={intent} />;
}
