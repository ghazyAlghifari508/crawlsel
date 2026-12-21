import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { getServerEnv } from "~/config/env.server";
import { getDb } from "~/db/index.server";
import { isAdminIdentity } from "~/features/admin/auth.server";
import { getSession } from "~/features/auth/session.server";
import { getPublicPricingCatalog } from "~/features/billing/catalog";
import { listUserCreditLedger } from "~/features/billing/services/ledger-queries";
import { readBillingAccountSummary } from "~/features/billing/services/subscriptions";
import type {
  AccountBillingData,
  PricingPageData,
  WorkspaceBillingSnapshot,
} from "~/features/billing/types";
import { resolveMidtransConfig, toPublicPaymentClientConfig } from "~/features/payments/config";
import { listUserPaymentOrders } from "~/features/payments/services/checkout";

export const loadPricingPageData = createServerFn({ method: "GET" }).handler(
  async (): Promise<PricingPageData> => {
    const env = getServerEnv();
    const payments = toPublicPaymentClientConfig(resolveMidtransConfig(env));
    const session = await getSession(getRequestHeaders());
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
    const session = await getSession(getRequestHeaders());
    if (!session) return null;

    const summary = await readBillingAccountSummary(getDb(), session.id);
    return {
      plan: summary.currentPlan,
      planName: summary.planCatalog.name,
      availableCredits: summary.activePeriod.availableCredits,
      allocatedCredits: summary.activePeriod.allocatedCredits,
      reservedCredits: summary.activePeriod.reservedCredits,
      consumedCredits: summary.activePeriod.consumedCredits,
      concurrentJobsLimit: summary.activePeriod.concurrentJobsLimit,
      maxPagesPerCrawl: summary.activePeriod.maxPagesPerCrawl,
      activeJobsCount: summary.activeJobsCount,
      periodEnd: summary.activePeriod.periodEnd,
    };
  },
);

export const loadAccountBillingData = createServerFn({ method: "GET" }).handler(
  async (): Promise<AccountBillingData | null> => {
    const session = await getSession(getRequestHeaders());
    if (!session) return null;

    const env = getServerEnv();
    const db = getDb();
    const payments = toPublicPaymentClientConfig(resolveMidtransConfig(env));
    const [billing, orders, ledgerPage, isAdmin] = await Promise.all([
      readBillingAccountSummary(db, session.id),
      listUserPaymentOrders(db, session.id, { limit: 20 }),
      listUserCreditLedger(db, session.id, { limit: 25 }),
      isAdminIdentity(db, session.id, env),
    ]);

    return {
      isAdmin,
      payments,
      billing,
      orders,
      ledger: ledgerPage.items,
    };
  },
);
