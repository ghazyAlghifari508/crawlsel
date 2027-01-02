import { getServerEnv, type ServerEnv } from "~/config/env.server";
import type { Database } from "~/db/index.server";
import { getDb } from "~/db/index.server";
import { reconcileDueBillingPeriods } from "~/features/billing/services/periods";
import { type MidtransConfig, resolveMidtransConfig } from "~/features/payments/config";
import {
  createMidtransClient,
  type MidtransClient,
} from "~/features/payments/services/midtrans-api";
import { reconcilePendingPayments } from "~/features/payments/services/reconcile";
import { resolveArtifactCapabilitySecret } from "~/features/scrape/services/artifacts/secret";
import {
  type BrowserProvider,
  createBrowserProvider,
  resolveBrowserProviderConfig,
} from "~/features/scrape/services/capture/provider-factory";
import type { ExtractionHandlerRegistry } from "~/features/scrape/services/jobs/handlers";
import { createProductionHandlerRegistry } from "~/features/scrape/services/server/production-registry";
import {
  processTemplateCreationForScrape,
  reconcileTemplateCreationIntents,
} from "~/features/templates/services/creation-worker";
import { createLogger, type Logger } from "~/lib/logger";
import type { ArtifactStore } from "~/lib/storage/artifact-store";
import { createArtifactStore, resolveArtifactStoreConfig } from "~/lib/storage/create-store";
import { startWorkerLoop, type WorkerLoopHandle } from "./worker-loop";

export interface WorkerRuntimeConfig {
  concurrency: number;
  jobTimeoutMs: number;
  browserMode: "local" | "cloudflare";
  artifactStoreKind: "fs" | "r2";
  logLevel: "debug" | "info" | "warn" | "error";
}

function workerRuntimeConfigFromEnv(env: ServerEnv): WorkerRuntimeConfig {
  return {
    concurrency: Number(env.SCRAPE_WORKER_CONCURRENCY),
    jobTimeoutMs: Number(env.SCRAPE_WORKER_JOB_TIMEOUT_MS),
    browserMode: env.SCRAPE_BROWSER_MODE,
    artifactStoreKind: env.SCRAPE_ARTIFACT_STORE,
    logLevel: env.LOG_LEVEL,
  };
}

export interface WorkerRuntimeDependencies {
  db: Database;
  registry: ExtractionHandlerRegistry;
  artifacts: ArtifactStore;
  provider: BrowserProvider;
  logger: Logger;
  capabilitySecret: string;
  midtransConfig: MidtransConfig;
  midtransClient: MidtransClient;
  adminEmails: string;
}

function createWorkerRuntimeDependencies(
  env: ServerEnv,
  options: {
    db?: Database;
    registry?: ExtractionHandlerRegistry;
    artifacts?: ArtifactStore;
    provider?: BrowserProvider;
    logger?: Logger;
  } = {},
): WorkerRuntimeDependencies {
  const config = workerRuntimeConfigFromEnv(env);
  const logger =
    options.logger ??
    createLogger({ level: config.logLevel, bindings: { process: "scrape-worker" } });
  const provider =
    options.provider ??
    createBrowserProvider(
      resolveBrowserProviderConfig({
        mode: env.SCRAPE_BROWSER_MODE,
        accountId: env.CF_ACCOUNT_ID,
        apiToken: env.CF_BROWSER_RUN_API_TOKEN,
      }),
    );
  const midtransConfig = resolveMidtransConfig(env);
  return {
    db: options.db ?? getDb(),
    registry: options.registry ?? createProductionHandlerRegistry(),
    artifacts: options.artifacts ?? createArtifactStore(resolveArtifactStoreConfig(env)),
    provider,
    logger,
    capabilitySecret: resolveArtifactCapabilitySecret(env),
    midtransConfig,
    midtransClient: createMidtransClient(midtransConfig),
    adminEmails: env.ADMIN_EMAILS,
  };
}

export function startWorker(
  dependencies: WorkerRuntimeDependencies,
  options: {
    signal: AbortSignal;
    concurrency?: number;
    jobTimeoutMs?: number;
  },
): WorkerLoopHandle {
  const templateDeps = { db: dependencies.db, store: dependencies.artifacts };
  const adminEnv = { ADMIN_EMAILS: dependencies.adminEmails };
  return startWorkerLoop({
    db: dependencies.db,
    registry: dependencies.registry,
    artifacts: dependencies.artifacts,
    acquireBrowser: () => dependencies.provider.acquire(),
    logger: dependencies.logger,
    signal: options.signal,
    onJobSettled: async (jobId) => {
      await processTemplateCreationForScrape(templateDeps, jobId, adminEnv);
    },
    onMaintenanceTick: async () => {
      await reconcileDueBillingPeriods(dependencies.db);
      await reconcilePendingPayments(dependencies.db, {
        midtransConfig: dependencies.midtransConfig,
        midtransClient: dependencies.midtransClient,
      });
      await reconcileTemplateCreationIntents(templateDeps, adminEnv);
    },
    ...(options.concurrency === undefined ? {} : { concurrency: options.concurrency }),
    ...(options.jobTimeoutMs === undefined ? {} : { jobTimeoutMs: options.jobTimeoutMs }),
  });
}

export function loadWorkerRuntime(): {
  dependencies: WorkerRuntimeDependencies;
  config: WorkerRuntimeConfig;
} {
  const env = getServerEnv();
  return {
    dependencies: createWorkerRuntimeDependencies(env),
    config: workerRuntimeConfigFromEnv(env),
  };
}
