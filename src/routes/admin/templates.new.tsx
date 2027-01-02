import { createFileRoute } from "@tanstack/react-router";
import { TemplateEditor } from "~/features/templates/components/admin/template-editor";
import { TEMPLATE_TYPES, type TemplateType } from "~/features/templates/types/template";

interface NewTemplateSearch {
  type: TemplateType;
}

export const Route = createFileRoute("/admin/templates/new")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  validateSearch: (raw: Record<string, unknown>): NewTemplateSearch => ({
    type: TEMPLATE_TYPES.find((item) => item === raw.type) ?? "design_md",
  }),
  component: AdminNewTemplatePage,
});

function AdminNewTemplatePage() {
  const { type } = Route.useSearch();
  return <TemplateEditor key={type} mode="create" type={type} />;
}
