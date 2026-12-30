import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { isAdminIdentity } from "~/features/admin/auth.server";
import { adminOnly } from "~/features/admin/services/admin-guard";
import { listAdminJobs, listAdminPayments } from "~/features/admin/services/operations";
import {
  listAdminUsers,
  readAdminOverview,
  readAdminUserDetail,
} from "~/features/admin/services/queries";
import type {
  AdminJobsFilter,
  AdminOverviewData,
  AdminPaymentOrderItem,
  AdminPaymentsFilter,
  AdminScrapeJobItem,
  AdminUserDetailData,
  AdminUserListItem,
} from "~/features/admin/types";
import { getRequestSession } from "~/features/auth/request.server";
import { planIdSchema } from "~/features/billing/catalog";
import { resolveMidtransConfig } from "~/features/payments/config";
import { SCRAPE_MODES, SCRAPE_STATUSES } from "~/features/scrape/types/status";

const usersFilterSchema = z.object({
  search: z.string().max(120).optional(),
  plan: planIdSchema.optional(),
});

const paymentsFilterSchema = z.object({
  status: z
    .enum([
      "creating_payment",
      "pending",
      "paid",
      "failed",
      "expired",
      "cancelled",
      "refunded",
      "chargeback",
    ])
    .optional(),
  reconciliation: z.enum(["not_required", "pending_review", "resolved"]).optional(),
  search: z.string().max(120).optional(),
});

const jobsFilterSchema = z.object({
  mode: z.enum(SCRAPE_MODES).optional(),
  status: z.enum(SCRAPE_STATUSES).optional(),
  search: z.string().max(120).optional(),
});

const userIdSchema = z.string().min(1).max(128);

export type AdminAccessCheck =
  { status: "unauthenticated" } | { status: "forbidden" } | { status: "allowed"; email: string };

async function checkAdminAccess(): Promise<AdminAccessCheck> {
  const session = await getRequestSession();
  if (!session) return { status: "unauthenticated" };
  const allowed = await isAdminIdentity(getDb(), session.id, getServerEnv());
  return allowed ? { status: "allowed", email: session.email } : { status: "forbidden" };
}

/** Capability check for the account menu; a regular user is not an error there. */
export const loadAdminAccess = createServerFn({ method: "GET" }).handler(
  async (): Promise<AdminAccessCheck> => checkAdminAccess(),
);

/** The same check for the /admin pages, where a denied request answers 403. */
export const loadAdminGate = createServerFn({ method: "GET" }).handler(
  async (): Promise<AdminAccessCheck> => {
    const access = await checkAdminAccess();
    if (access.status === "forbidden") setResponseStatus(403);
    return access;
  },
);

export const loadAdminOverview = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .handler(async (): Promise<AdminOverviewData> => readAdminOverview(getDb()));

export const loadAdminUsers = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => usersFilterSchema.parse(raw))
  .handler(async ({ data }): Promise<{ items: AdminUserListItem[]; total: number }> => {
    return listAdminUsers(getDb(), getServerEnv(), { search: data.search, plan: data.plan });
  });

export const loadAdminUserDetail = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => userIdSchema.parse(raw))
  .handler(async ({ data }): Promise<AdminUserDetailData | null> => {
    return readAdminUserDetail(getDb(), data);
  });

export const loadAdminPayments = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => paymentsFilterSchema.parse(raw))
  .handler(
    async ({ data }): Promise<{ items: AdminPaymentOrderItem[]; midtransConfigured: boolean }> => {
      const midtransConfigured = resolveMidtransConfig(getServerEnv()).configured;
      const items = await listAdminPayments(getDb(), data as AdminPaymentsFilter);
      return { items, midtransConfigured };
    },
  );

export const loadAdminJobs = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => jobsFilterSchema.parse(raw))
  .handler(async ({ data }): Promise<AdminScrapeJobItem[]> => {
    return listAdminJobs(getDb(), data as AdminJobsFilter);
  });
