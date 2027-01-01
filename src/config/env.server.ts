import { z } from "zod";

export class EnvironmentConfigurationError extends Error {
  readonly code = "ENV_CONFIGURATION_ERROR";

  constructor(message: string) {
    super(message);
    this.name = "EnvironmentConfigurationError";
  }
}

function isHttpOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.username === "" &&
      url.password === "" &&
      url.pathname === "/" &&
      url.search === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
}

function isPostgresUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "postgres:" || url.protocol === "postgresql:") &&
      url.hostname.length > 0 &&
      url.pathname.length > 1
    );
  } catch {
    return false;
  }
}

function readString(raw: Record<string, string | undefined>, key: string): string {
  const value = raw[key];
  return typeof value === "string" ? value.trim() : "";
}

const serverEnvSchema = z
  .object({
    BETTER_AUTH_URL: z.string().superRefine((value, ctx) => {
      if (value.length === 0) {
        ctx.addIssue({ code: "custom", message: "BETTER_AUTH_URL is required" });
        return;
      }
      if (!isHttpOrigin(value)) {
        ctx.addIssue({
          code: "custom",
          message:
            "BETTER_AUTH_URL must be a valid http(s) origin without path, query or credentials",
        });
      }
    }),
    DATABASE_URL: z.string().superRefine((value, ctx) => {
      if (value.length === 0) {
        ctx.addIssue({ code: "custom", message: "DATABASE_URL is required" });
        return;
      }
      if (!isPostgresUrl(value)) {
        ctx.addIssue({
          code: "custom",
          message: "DATABASE_URL must be a valid postgres:// or postgresql:// URL",
        });
      }
    }),
    DATABASE_URL_TEST: z.string().superRefine((value, ctx) => {
      if (value.length > 0 && !isPostgresUrl(value)) {
        ctx.addIssue({
          code: "custom",
          message: "DATABASE_URL_TEST must be a valid postgres:// or postgresql:// URL",
        });
      }
    }),
    BETTER_AUTH_SECRET: z.string().superRefine((value, ctx) => {
      if (value.length === 0) {
        ctx.addIssue({ code: "custom", message: "BETTER_AUTH_SECRET is required" });
        return;
      }
      if (value.length < 32) {
        ctx.addIssue({
          code: "custom",
          message: "BETTER_AUTH_SECRET must be at least 32 characters",
        });
      }
    }),
    GOOGLE_CLIENT_ID: z.string(),
    GOOGLE_CLIENT_SECRET: z.string(),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]),
    SCRAPE_BROWSER_MODE: z.enum(["local", "cloudflare"]),
    CF_ACCOUNT_ID: z.string(),
    CF_BROWSER_RUN_API_TOKEN: z.string(),
    SCRAPE_ARTIFACT_STORE: z.enum(["fs", "r2"]),
    SCRAPE_ARTIFACT_DIR: z.string().superRefine((value, ctx) => {
      if (value.length === 0) {
        ctx.addIssue({
          code: "custom",
          message: "SCRAPE_ARTIFACT_DIR is required for the fs store",
        });
      }
    }),
    R2_ENDPOINT: z.string(),
    R2_BUCKET_NAME: z.string(),
    R2_ACCESS_KEY_ID: z.string(),
    R2_SECRET_ACCESS_KEY: z.string(),
    ARTIFACT_CAPABILITY_SECRET: z.string(),
    SCRAPE_WORKER_CONCURRENCY: z.string(),
    SCRAPE_WORKER_JOB_TIMEOUT_MS: z.string(),
    NINE_ROUTER_URL: z.string(),
    NINE_ROUTER_API_KEY: z.string(),
    SCRAPE_AI_MODEL: z.string(),
    SCRAPE_AI_VISION_ENABLED: z.enum(["true", "false"]),
    MIDTRANS_ENVIRONMENT: z.enum(["sandbox", "production"]),
    MIDTRANS_SERVER_KEY: z.string(),
    MIDTRANS_CLIENT_KEY: z.string(),
    ADMIN_EMAILS: z.string(),
  })
  .superRefine((env, ctx) => {
    const hasClientId = env.GOOGLE_CLIENT_ID.length > 0;
    const hasClientSecret = env.GOOGLE_CLIENT_SECRET.length > 0;
    if (hasClientId !== hasClientSecret) {
      ctx.addIssue({
        code: "custom",
        path: ["GOOGLE_CLIENT_ID"],
        message: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must both be set or both be empty",
      });
    }
    if (env.SCRAPE_BROWSER_MODE === "cloudflare") {
      if (env.CF_ACCOUNT_ID.length === 0 || env.CF_BROWSER_RUN_API_TOKEN.length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["CF_ACCOUNT_ID"],
          message:
            "CF_ACCOUNT_ID and CF_BROWSER_RUN_API_TOKEN are required when SCRAPE_BROWSER_MODE=cloudflare",
        });
      }
    }
    const r2Values = [
      env.R2_ENDPOINT,
      env.R2_BUCKET_NAME,
      env.R2_ACCESS_KEY_ID,
      env.R2_SECRET_ACCESS_KEY,
    ];
    const hasAnyR2 = r2Values.some((value) => value.length > 0);
    if (env.SCRAPE_ARTIFACT_STORE === "r2") {
      if (r2Values.some((value) => value.length === 0)) {
        ctx.addIssue({
          code: "custom",
          path: ["R2_ENDPOINT"],
          message:
            "R2_ENDPOINT, R2_BUCKET_NAME, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are required when SCRAPE_ARTIFACT_STORE=r2",
        });
      } else if (!env.R2_ENDPOINT.startsWith("https://")) {
        ctx.addIssue({
          code: "custom",
          path: ["R2_ENDPOINT"],
          message: "R2_ENDPOINT must use https",
        });
      }
    } else if (hasAnyR2 && r2Values.some((value) => value.length === 0)) {
      ctx.addIssue({
        code: "custom",
        path: ["R2_ENDPOINT"],
        message: "R2 configuration must be complete or entirely empty",
      });
    }
    if (env.ARTIFACT_CAPABILITY_SECRET.length > 0 && env.ARTIFACT_CAPABILITY_SECRET.length < 32) {
      ctx.addIssue({
        code: "custom",
        path: ["ARTIFACT_CAPABILITY_SECRET"],
        message: "ARTIFACT_CAPABILITY_SECRET must be at least 32 characters when set",
      });
    }
    const concurrency = Number(env.SCRAPE_WORKER_CONCURRENCY);
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) {
      ctx.addIssue({
        code: "custom",
        path: ["SCRAPE_WORKER_CONCURRENCY"],
        message: "SCRAPE_WORKER_CONCURRENCY must be an integer between 1 and 8",
      });
    }
    const jobTimeout = Number(env.SCRAPE_WORKER_JOB_TIMEOUT_MS);
    if (!Number.isInteger(jobTimeout) || jobTimeout < 5_000 || jobTimeout > 900_000) {
      ctx.addIssue({
        code: "custom",
        path: ["SCRAPE_WORKER_JOB_TIMEOUT_MS"],
        message: "SCRAPE_WORKER_JOB_TIMEOUT_MS must be an integer between 5000 and 900000",
      });
    }
    const hasMidtransServer = env.MIDTRANS_SERVER_KEY.length > 0;
    const hasMidtransClient = env.MIDTRANS_CLIENT_KEY.length > 0;
    if (hasMidtransServer !== hasMidtransClient) {
      ctx.addIssue({
        code: "custom",
        path: ["MIDTRANS_SERVER_KEY"],
        message: "MIDTRANS_SERVER_KEY and MIDTRANS_CLIENT_KEY must both be set or both be empty",
      });
    }
    if (
      env.MIDTRANS_ENVIRONMENT === "production" &&
      (env.MIDTRANS_SERVER_KEY.startsWith("SB-Mid-") ||
        env.MIDTRANS_CLIENT_KEY.startsWith("SB-Mid-"))
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["MIDTRANS_ENVIRONMENT"],
        message: "Sandbox Midtrans keys cannot be used when MIDTRANS_ENVIRONMENT=production",
      });
    }
  })
  .transform((env) => ({
    ...env,
    BETTER_AUTH_URL: new URL(env.BETTER_AUTH_URL).origin,
  }));

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(raw: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse({
    BETTER_AUTH_URL: readString(raw, "BETTER_AUTH_URL"),
    DATABASE_URL: readString(raw, "DATABASE_URL"),
    DATABASE_URL_TEST: readString(raw, "DATABASE_URL_TEST"),
    BETTER_AUTH_SECRET: readString(raw, "BETTER_AUTH_SECRET"),
    GOOGLE_CLIENT_ID: readString(raw, "GOOGLE_CLIENT_ID"),
    GOOGLE_CLIENT_SECRET: readString(raw, "GOOGLE_CLIENT_SECRET"),
    LOG_LEVEL: readString(raw, "LOG_LEVEL") || "info",
    SCRAPE_BROWSER_MODE: readString(raw, "SCRAPE_BROWSER_MODE") || "local",
    CF_ACCOUNT_ID: readString(raw, "CF_ACCOUNT_ID"),
    CF_BROWSER_RUN_API_TOKEN: readString(raw, "CF_BROWSER_RUN_API_TOKEN"),
    SCRAPE_ARTIFACT_STORE: readString(raw, "SCRAPE_ARTIFACT_STORE") || "fs",
    SCRAPE_ARTIFACT_DIR: readString(raw, "SCRAPE_ARTIFACT_DIR") || ".data/artifacts",
    R2_ENDPOINT: readString(raw, "R2_ENDPOINT"),
    R2_BUCKET_NAME: readString(raw, "R2_BUCKET_NAME"),
    R2_ACCESS_KEY_ID: readString(raw, "R2_ACCESS_KEY_ID"),
    R2_SECRET_ACCESS_KEY: readString(raw, "R2_SECRET_ACCESS_KEY"),
    ARTIFACT_CAPABILITY_SECRET: readString(raw, "ARTIFACT_CAPABILITY_SECRET"),
    SCRAPE_WORKER_CONCURRENCY: readString(raw, "SCRAPE_WORKER_CONCURRENCY") || "1",
    SCRAPE_WORKER_JOB_TIMEOUT_MS: readString(raw, "SCRAPE_WORKER_JOB_TIMEOUT_MS") || "180000",
    NINE_ROUTER_URL: readString(raw, "NINE_ROUTER_URL"),
    NINE_ROUTER_API_KEY: readString(raw, "NINE_ROUTER_API_KEY"),
    SCRAPE_AI_MODEL: readString(raw, "SCRAPE_AI_MODEL"),
    SCRAPE_AI_VISION_ENABLED: readString(raw, "SCRAPE_AI_VISION_ENABLED") || "false",
    MIDTRANS_ENVIRONMENT: readString(raw, "MIDTRANS_ENVIRONMENT") || "sandbox",
    MIDTRANS_SERVER_KEY: readString(raw, "MIDTRANS_SERVER_KEY"),
    MIDTRANS_CLIENT_KEY: readString(raw, "MIDTRANS_CLIENT_KEY"),
    ADMIN_EMAILS: readString(raw, "ADMIN_EMAILS"),
  });

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => {
        const path = issue.path.length > 0 ? issue.path.join(".") : "environment";
        return `${path}: ${issue.message}`;
      })
      .join("; ");
    throw new EnvironmentConfigurationError(`Invalid server environment: ${details}`);
  }

  return result.data;
}

let cachedServerEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (!cachedServerEnv) {
    cachedServerEnv = parseServerEnv(process.env);
  }
  return cachedServerEnv;
}

function databaseIdentity(connectionString: string): string {
  const url = new URL(connectionString);
  return `${url.hostname}:${url.port || "5432"}${url.pathname}`;
}

export function getTestDatabaseUrl(): string {
  const env = getServerEnv();
  if (env.DATABASE_URL_TEST.length === 0) {
    throw new EnvironmentConfigurationError(
      "DATABASE_URL_TEST is required for integration tests and must point to an isolated database",
    );
  }
  if (databaseIdentity(env.DATABASE_URL_TEST) === databaseIdentity(env.DATABASE_URL)) {
    throw new EnvironmentConfigurationError(
      "DATABASE_URL_TEST must not point to the same database as DATABASE_URL",
    );
  }
  return env.DATABASE_URL_TEST;
}
