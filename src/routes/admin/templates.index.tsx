import { createFileRoute } from "@tanstack/react-router";
import { parseAdminPageParam } from "~/features/admin/components/admin-shell-context";
import { AdminTemplatesView } from "~/features/templates/components/admin/admin-templates-view";
import {
  loadAdminActiveTemplateCreations,
  loadAdminTemplates,
} from "~/features/templates/services/admin-server-fn";
import {
  TEMPLATE_CATEGORIES,
  TEMPLATE_STATUSES,
  TEMPLATE_TYPES,
  type TemplateCategory,
  type TemplateStatus,
  type TemplateType,
} from "~/features/templates/types/template";

interface AdminTemplatesSearch {
  type?: TemplateType;
  status?: TemplateStatus;
  category?: TemplateCategory;
  search?: string;
  page?: number;
}

export const Route = createFileRoute("/admin/templates/")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  validateSearch: (raw: Record<string, unknown>): AdminTemplatesSearch => {
    const type = TEMPLATE_TYPES.find((item) => item === raw.type);
    const status = TEMPLATE_STATUSES.find((item) => item === raw.status);
    const category = TEMPLATE_CATEGORIES.find((item) => item === raw.category);
    const search =
      typeof raw.search === "string" && raw.search.trim().length > 0
        ? raw.search.trim().slice(0, 120)
        : undefined;
    const page = parseAdminPageParam(raw.page);
    return {
      ...(type ? { type } : {}),
      ...(status ? { status } : {}),
      ...(category ? { category } : {}),
      ...(search ? { search } : {}),
      ...(page ? { page } : {}),
    };
  },
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    if (context.adminAccess.status !== "allowed") return null;
    const [page, activeCreations] = await Promise.all([
      loadAdminTemplates({ data: { ...deps, pageSize: 10 } }),
      loadAdminActiveTemplateCreations(),
    ]);
    return { page, activeCreations };
  },
  component: AdminTemplatesPage,
});

function AdminTemplatesPage() {
  const search = Route.useSearch();
  const loaded = Route.useLoaderData();
  if (!loaded) return null;
  return (
    <AdminTemplatesView
      data={loaded.page}
      activeCreations={loaded.activeCreations}
      initialType={search.type}
      initialStatus={search.status}
      initialCategory={search.category}
      initialSearch={search.search}
    />
  );
}
