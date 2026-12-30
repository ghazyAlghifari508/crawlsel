import { createFileRoute } from "@tanstack/react-router";
import { AdminJobsView } from "~/features/admin/components/admin-jobs-view";
import { parseAdminPageParam } from "~/features/admin/components/admin-shell-context";
import { loadAdminJobs } from "~/features/admin/services/server-fn";
import {
  SCRAPE_MODES,
  SCRAPE_STATUSES,
  type ScrapeMode,
  type ScrapeStatus,
} from "~/features/scrape/types/status";

interface AdminJobsSearch {
  mode?: ScrapeMode;
  status?: ScrapeStatus;
  search?: string;
  page?: number;
}

const MODE_SET = new Set<string>(SCRAPE_MODES);
const STATUS_SET = new Set<string>(SCRAPE_STATUSES);

export const Route = createFileRoute("/admin/jobs")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  validateSearch: (raw: Record<string, unknown>): AdminJobsSearch => ({
    ...(typeof raw.search === "string" && raw.search.trim().length > 0
      ? { search: raw.search.trim() }
      : {}),
    ...(typeof raw.mode === "string" && MODE_SET.has(raw.mode)
      ? { mode: raw.mode as ScrapeMode }
      : {}),
    ...(typeof raw.status === "string" && STATUS_SET.has(raw.status)
      ? { status: raw.status as ScrapeStatus }
      : {}),
    ...(parseAdminPageParam(raw.page) ? { page: parseAdminPageParam(raw.page) } : {}),
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    if (context.adminAccess.status !== "allowed") return null;
    return loadAdminJobs({ data: deps });
  },
  component: AdminJobsPage,
});

function AdminJobsPage() {
  const search = Route.useSearch();
  const data = Route.useLoaderData();
  if (!data) return null;
  return (
    <AdminJobsView
      data={data}
      initialSearch={search.search}
      initialMode={search.mode}
      initialStatus={search.status}
    />
  );
}
