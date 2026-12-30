import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { users } from "~/db/schema";
import { isAdminIdentity } from "~/features/admin/auth.server";
import { ADMIN_PAGE_SIZE } from "~/features/admin/components/admin-shell-context";
import { adminOnly } from "~/features/admin/services/admin-guard";
import { readAdminJobsPage, readAdminPaymentsPage } from "~/features/admin/services/operations";
import {
  readAdminOverview,
  readAdminUserDetail,
  readAdminUserPaymentsPage,
  readAdminUsersPage,
} from "~/features/admin/services/queries";
import type {
  AdminIdentity,
  AdminOverviewData,
  AdminPage,
  AdminPaymentOrder,
  AdminPaymentOrderItem,
  AdminScrapeJobItem,
  AdminUserDetailData,
  AdminUserListItem,
} from "~/features/admin/types";
import { getRequestSession } from "~/features/auth/request.server";
import { planIdSchema } from "~/features/billing/catalog";
import { billingPageRequestSchema } from "~/features/billing/pagination";
import { readCreditActivityPage } from "~/features/billing/services/ledger-queries";
import type { CreditLedgerItem } from "~/features/billing/types";
import { resolveMidtransConfig } from "~/features/payments/config";
import { SCRAPE_MODES, SCRAPE_STATUSES } from "~/features/scrape/types/status";
import { sanitizeGoogleAvatarUrl } from "~/lib/avatar";

const paginationFields = {
  page: billingPageRequestSchema.shape.page.optional(),
  pageSize: billingPageRequestSchema.shape.pageSize.optional(),
};

const usersFilterSchema = z.object({
  search: z.string().max(120).optional(),
  plan: planIdSchema.optional(),
  ...paginationFields,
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
  ...paginationFields,
});

const jobsFilterSchema = z.object({
  mode: z.enum(SCRAPE_MODES).optional(),
  status: z.enum(SCRAPE_STATUSES).optional(),
  search: z.string().max(120).optional(),
  ...paginationFields,
});

const userIdSchema = z.string().min(1).max(128);

const userPageSchema = z.object({
  userId: userIdSchema,
  ...paginationFields,
});

export type AdminAccessCheck =
  { status: "unauthenticated" } | { status: "forbidden" } | { status: "allowed"; email: string };

export type AdminGateCheck =
  { status: "unauthenticated" } | { status: "forbidden" } | ({ status: "allowed" } & AdminIdentity);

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
  async (): Promise<AdminGateCheck> => {
    const session = await getRequestSession();
    if (!session) return { status: "unauthenticated" };
    const db = getDb();
    const allowed = await isAdminIdentity(db, session.id, getServerEnv());
    if (!allowed) {
      setResponseStatus(403);
      return { status: "forbidden" };
    }
    const [row] = await db
      .select({ name: users.name, image: users.image })
      .from(users)
      .where(eq(users.id, session.id))
      .limit(1);
    return {
      status: "allowed",
      email: session.email,
      name: row?.name ?? "",
      image: sanitizeGoogleAvatarUrl(row?.image),
    };
  },
);

export const loadAdminOverview = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .handler(async (): Promise<AdminOverviewData> => readAdminOverview(getDb()));

export const loadAdminUsers = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => usersFilterSchema.parse(raw))
  .handler(async ({ data }): Promise<AdminPage<AdminUserListItem>> => {
    return readAdminUsersPage(getDb(), getServerEnv(), data);
  });

export const loadAdminUserDetail = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => userIdSchema.parse(raw))
  .handler(async ({ data }): Promise<AdminUserDetailData | null> => {
    return readAdminUserDetail(getDb(), data);
  });

export const loadAdminUserCreditLedgerPage = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => userPageSchema.parse(raw))
  .handler(async ({ data }): Promise<AdminPage<CreditLedgerItem>> => {
    const page = await readCreditActivityPage(getDb(), data.userId, {
      page: data.page ?? 1,
      pageSize: data.pageSize ?? ADMIN_PAGE_SIZE,
    });
    return { ...page, hasAny: page.total > 0 };
  });

export const loadAdminUserPaymentsPage = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => userPageSchema.parse(raw))
  .handler(async ({ data }): Promise<AdminPage<AdminPaymentOrder>> => {
    return readAdminUserPaymentsPage(getDb(), data.userId, {
      page: data.page ?? 1,
      pageSize: data.pageSize ?? ADMIN_PAGE_SIZE,
    });
  });

export const loadAdminPayments = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => paymentsFilterSchema.parse(raw))
  .handler(
    async ({
      data,
    }): Promise<{ page: AdminPage<AdminPaymentOrderItem>; midtransConfigured: boolean }> => {
      const midtransConfigured = resolveMidtransConfig(getServerEnv()).configured;
      const page = await readAdminPaymentsPage(getDb(), data);
      return { page, midtransConfigured };
    },
  );

export const loadAdminJobs = createServerFn({ method: "GET" })
  .middleware([adminOnly])
  .validator((raw: unknown) => jobsFilterSchema.parse(raw))
  .handler(async ({ data }): Promise<AdminPage<AdminScrapeJobItem>> => {
    return readAdminJobsPage(getDb(), data);
  });
