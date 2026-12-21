import { createFileRoute } from "@tanstack/react-router";
import { AdminPaymentsView } from "~/features/admin/components/admin-payments-view";
import { loadAdminPayments } from "~/features/admin/services/server-fn";
import type { PaymentOrderStatus, PaymentReconciliationStatus } from "~/features/billing/types";

interface AdminPaymentsSearch {
  status?: PaymentOrderStatus;
  reconciliation?: PaymentReconciliationStatus;
  search?: string;
}

const VALID_STATUSES = new Set<string>([
  "creating_payment",
  "pending",
  "paid",
  "failed",
  "expired",
  "cancelled",
  "refunded",
  "chargeback",
]);

const VALID_RECON = new Set<string>(["not_required", "pending_review", "resolved"]);

export const Route = createFileRoute("/admin/payments")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  validateSearch: (raw: Record<string, unknown>): AdminPaymentsSearch => ({
    ...(typeof raw.search === "string" && raw.search.trim().length > 0
      ? { search: raw.search.trim() }
      : {}),
    ...(typeof raw.status === "string" && VALID_STATUSES.has(raw.status)
      ? { status: raw.status as PaymentOrderStatus }
      : {}),
    ...(typeof raw.reconciliation === "string" && VALID_RECON.has(raw.reconciliation)
      ? { reconciliation: raw.reconciliation as PaymentReconciliationStatus }
      : {}),
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    if (context.adminAccess.status !== "allowed") return null;
    return loadAdminPayments({ data: deps });
  },
  component: AdminPaymentsPage,
});

function AdminPaymentsPage() {
  const search = Route.useSearch();
  const data = Route.useLoaderData();
  if (!data) return null;
  return (
    <AdminPaymentsView
      orders={data.items}
      midtransConfigured={data.midtransConfigured}
      initialSearch={search.search}
      initialStatus={search.status}
      initialReconciliation={search.reconciliation}
    />
  );
}
