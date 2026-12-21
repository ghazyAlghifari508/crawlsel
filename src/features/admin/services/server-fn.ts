import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { isAdminIdentity, requireRequestAdmin } from "~/features/admin/auth.server";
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
import { getSession } from "~/features/auth/session.server";
import { PLAN_IDS } from "~/features/billing/catalog";
import { resolveMidtransConfig } from "~/features/payments/config";
import { SCRAPE_MODES, SCRAPE_STATUSES } from "~/features/scrape/types/status";

const usersFilterSchema = z.object({
  search: z.string().max(120).optional(),
  plan: z.enum(PLAN_IDS).optional(),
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

export const loadAdminAccess = createServerFn({ method: "GET" }).handler(
  async (): Promise<AdminAccessCheck> => {
    const session = await getSession(getRequestHeaders());
    if (!session) return { status: "unauthenticated" };
    const allowed = await isAdminIdentity(getDb(), session.id, getServerEnv());
    return allowed ? { status: "allowed", email: session.email } : { status: "forbidden" };
  },
);

export const loadAdminOverview = createServerFn({ method: "GET" }).handler(
  async (): Promise<AdminOverviewData> => {
    await requireRequestAdmin();
    return readAdminOverview(getDb());
  },
);

export const loadAdminUsers = createServerFn({ method: "GET" })
  .validator((raw: unknown) => usersFilterSchema.parse(raw))
  .handler(async ({ data }): Promise<{ items: AdminUserListItem[]; total: number }> => {
    await requireRequestAdmin();
    return listAdminUsers(getDb(), { search: data.search, plan: data.plan });
  });

export const loadAdminUserDetail = createServerFn({ method: "GET" })
  .validator((raw: unknown) => userIdSchema.parse(raw))
  .handler(async ({ data }): Promise<AdminUserDetailData | null> => {
    await requireRequestAdmin();
    return readAdminUserDetail(getDb(), data);
  });

export const loadAdminPayments = createServerFn({ method: "GET" })
  .validator((raw: unknown) => paymentsFilterSchema.parse(raw))
  .handler(
    async ({ data }): Promise<{ items: AdminPaymentOrderItem[]; midtransConfigured: boolean }> => {
      await requireRequestAdmin();
      const midtransConfigured = resolveMidtransConfig(getServerEnv()).configured;
      const items = await listAdminPayments(getDb(), data as AdminPaymentsFilter);
      return { items, midtransConfigured };
    },
  );

export const loadAdminJobs = createServerFn({ method: "GET" })
  .validator((raw: unknown) => jobsFilterSchema.parse(raw))
  .handler(async ({ data }): Promise<AdminScrapeJobItem[]> => {
    await requireRequestAdmin();
    return listAdminJobs(getDb(), data as AdminJobsFilter);
  });
