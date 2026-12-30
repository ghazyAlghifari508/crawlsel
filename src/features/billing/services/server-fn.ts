import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { getRequestSession } from "~/features/auth/request.server";
import { getPublicPricingCatalog } from "~/features/billing/catalog";
import { effectiveCreditAllocation } from "~/features/billing/credit-balance";
import {
  type BillingPageResult,
  billingPageRequestSchema,
  creditActivityPageRequestSchema,
} from "~/features/billing/pagination";
import { readCreditActivityProjectionPage } from "~/features/billing/services/activity-queries";
import { readBillingAccountSummary } from "~/features/billing/services/subscriptions";
import type {
  AccountBillingData,
  BillingPaymentOrder,
  CreditActivityItem,
  PricingPageData,
  WorkspaceBillingSnapshot,
} from "~/features/billing/types";
import { resolveMidtransConfig, toPublicPaymentClientConfig } from "~/features/payments/config";
import {
  readOwnedPaymentOrder,
  readPaymentHistoryPage,
} from "~/features/payments/services/history";

export const loadPricingPageData = createServerFn({ method: "GET" }).handler(
  async (): Promise<PricingPageData> => {
    const env = getServerEnv();
    const payments = toPublicPaymentClientConfig(resolveMidtransConfig(env));
    const session = await getRequestSession();
    const billing = session ? await readBillingAccountSummary(getDb(), session.id) : null;

    return {
      catalog: getPublicPricingCatalog(),
      payments,
      billing,
    };
  },
);

export const loadWorkspaceBillingSnapshot = createServerFn({ method: "GET" }).handler(
  async (): Promise<WorkspaceBillingSnapshot | null> => {
    const session = await getRequestSession();
    if (!session) return null;

    const summary = await readBillingAccountSummary(getDb(), session.id);
    return {
      plan: summary.currentPlan,
      planName: summary.planCatalog.name,
      availableCredits: summary.activePeriod.availableCredits,
      allocatedCredits: summary.activePeriod.allocatedCredits,
      effectiveAllocatedCredits: effectiveCreditAllocation(summary.activePeriod),
      planChangeAvailable: summary.eligibility.pro.allowed || summary.eligibility.max.allowed,
      reservedCredits: summary.activePeriod.reservedCredits,
      consumedCredits: summary.activePeriod.consumedCredits,
      concurrentJobsLimit: summary.activePeriod.concurrentJobsLimit,
      maxPagesPerCrawl: summary.activePeriod.maxPagesPerCrawl,
      activeJobsCount: summary.activeJobsCount,
      periodEnd: summary.activePeriod.periodEnd,
    };
  },
);

async function pageResult<T>(
  read: () => Promise<import("~/features/billing/pagination").BillingPage<T>>,
): Promise<BillingPageResult<T>> {
  try {
    return { kind: "ready", data: await read() };
  } catch {
    return { kind: "error" };
  }
}

export const loadCreditActivityPage = createServerFn({ method: "GET" })
  .validator((raw: unknown) => creditActivityPageRequestSchema.parse(raw))
  .handler(async ({ data }): Promise<BillingPageResult<CreditActivityItem>> => {
    const session = await getRequestSession();
    if (!session) return { kind: "unauthenticated" };
    return pageResult(() => readCreditActivityProjectionPage(getDb(), session.id, data));
  });

export const loadPaymentHistoryPage = createServerFn({ method: "GET" })
  .validator((raw: unknown) => billingPageRequestSchema.parse(raw))
  .handler(async ({ data }): Promise<BillingPageResult<BillingPaymentOrder>> => {
    const session = await getRequestSession();
    if (!session) return { kind: "unauthenticated" };
    return pageResult(() => readPaymentHistoryPage(getDb(), session.id, data));
  });

export const loadAccountBillingData = createServerFn({ method: "GET" })
  .validator((raw: unknown) => z.object({ order: z.string().max(128).optional() }).parse(raw))
  .handler(async ({ data }): Promise<AccountBillingData | null> => {
    const session = await getRequestSession();
    if (!session) return null;
    const db = getDb();
    const payments = toPublicPaymentClientConfig(resolveMidtransConfig(getServerEnv()));
    const billing = await readBillingAccountSummary(db, session.id);
    const orderRequest = billingPageRequestSchema.parse({});
    const activityRequest = creditActivityPageRequestSchema.parse({});
    const [orders, activity, highlightedOrder] = await Promise.all([
      pageResult(() => readPaymentHistoryPage(db, session.id, orderRequest)),
      pageResult(() => readCreditActivityProjectionPage(db, session.id, activityRequest)),
      data.order || billing.pendingCheckoutOrderId
        ? readOwnedPaymentOrder(
            db,
            session.id,
            data.order ?? billing.pendingCheckoutOrderId ?? "",
          ).catch(() => null)
        : null,
    ]);
    return { payments, billing, orders, activity, highlightedOrder };
  });
