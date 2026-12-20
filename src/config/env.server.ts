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
