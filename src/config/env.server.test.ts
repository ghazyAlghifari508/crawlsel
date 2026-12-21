import { describe, expect, it } from "vitest";
import {
  EnvironmentConfigurationError,
  getTestDatabaseUrl,
  parseServerEnv,
} from "~/config/env.server";

const validEnv: Record<string, string> = {
  BETTER_AUTH_URL: "http://localhost:3000/",
  DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/crawlsel",
  DATABASE_URL_TEST: "postgresql://postgres:postgres@localhost:5432/crawlsel_test",
  BETTER_AUTH_SECRET: "a".repeat(32),
  GOOGLE_CLIENT_ID: "",
  GOOGLE_CLIENT_SECRET: "",
};

function captureEnvError(raw: Record<string, string | undefined>): EnvironmentConfigurationError {
  try {
    parseServerEnv(raw);
  } catch (error) {
    if (error instanceof EnvironmentConfigurationError) {
      return error;
    }
    throw error;
  }
  throw new Error("Expected parseServerEnv to throw");
}

describe("server environment validation", () => {
  it("parses valid configuration and normalizes the auth origin", () => {
    const env = parseServerEnv({ ...validEnv, BETTER_AUTH_URL: "  http://localhost:3000/  " });

    expect(env.BETTER_AUTH_URL).toBe("http://localhost:3000");
    expect(env.DATABASE_URL).toBe(validEnv.DATABASE_URL);
    expect(env.BETTER_AUTH_SECRET).toBe(validEnv.BETTER_AUTH_SECRET);
    expect(env.GOOGLE_CLIENT_ID).toBe("");
    expect(env.GOOGLE_CLIENT_SECRET).toBe("");
  });

  it("applies worker defaults and validates provider-specific requirements", () => {
    const defaults = parseServerEnv(validEnv);
    expect(defaults).toMatchObject({
      LOG_LEVEL: "info",
      SCRAPE_BROWSER_MODE: "local",
      SCRAPE_ARTIFACT_STORE: "fs",
      SCRAPE_ARTIFACT_DIR: ".data/artifacts",
      SCRAPE_WORKER_CONCURRENCY: "1",
      SCRAPE_WORKER_JOB_TIMEOUT_MS: "180000",
    });

    const cloudflare = captureEnvError({ ...validEnv, SCRAPE_BROWSER_MODE: "cloudflare" });
    expect(cloudflare.message).toContain("CF_ACCOUNT_ID and CF_BROWSER_RUN_API_TOKEN");
    expect(
      parseServerEnv({
        ...validEnv,
        SCRAPE_BROWSER_MODE: "cloudflare",
        CF_ACCOUNT_ID: "account",
        CF_BROWSER_RUN_API_TOKEN: "token",
      }).SCRAPE_BROWSER_MODE,
    ).toBe("cloudflare");

    expect(captureEnvError({ ...validEnv, SCRAPE_ARTIFACT_STORE: "r2" }).message).toContain(
      "R2_ENDPOINT, R2_BUCKET_NAME, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY",
    );
    const r2 = {
      R2_ENDPOINT: "https://account.r2.cloudflarestorage.com",
      R2_BUCKET_NAME: "bucket",
      R2_ACCESS_KEY_ID: "key",
      R2_SECRET_ACCESS_KEY: "secret",
    };
    expect(parseServerEnv({ ...validEnv, ...r2, SCRAPE_ARTIFACT_STORE: "r2" }).R2_BUCKET_NAME).toBe(
      "bucket",
    );
    expect(
      captureEnvError({
        ...validEnv,
        ...r2,
        SCRAPE_ARTIFACT_STORE: "r2",
        R2_ENDPOINT: "http://insecure.example",
      }).message,
    ).toContain("R2_ENDPOINT must use https");
    expect(captureEnvError({ ...validEnv, R2_ENDPOINT: "https://only.example" }).message).toContain(
      "R2 configuration must be complete",
    );
    expect(captureEnvError({ ...validEnv, ARTIFACT_CAPABILITY_SECRET: "short" }).message).toContain(
      "ARTIFACT_CAPABILITY_SECRET",
    );
    expect(captureEnvError({ ...validEnv, SCRAPE_WORKER_CONCURRENCY: "0" }).message).toContain(
      "SCRAPE_WORKER_CONCURRENCY",
    );
    expect(
      captureEnvError({ ...validEnv, SCRAPE_WORKER_JOB_TIMEOUT_MS: "9999999" }).message,
    ).toContain("SCRAPE_WORKER_JOB_TIMEOUT_MS");
    expect(captureEnvError({ ...validEnv, LOG_LEVEL: "verbose" }).message).toContain("LOG_LEVEL");
  });

  it("reads optional 9Router AI configuration without requiring it", () => {
    const defaults = parseServerEnv(validEnv);
    expect(defaults).toMatchObject({
      NINE_ROUTER_URL: "",
      NINE_ROUTER_API_KEY: "",
      SCRAPE_AI_MODEL: "",
      MIDTRANS_ENVIRONMENT: "sandbox",
      MIDTRANS_SERVER_KEY: "",
      MIDTRANS_CLIENT_KEY: "",
      ADMIN_EMAILS: "",
    });
    const configured = parseServerEnv({
      ...validEnv,
      NINE_ROUTER_URL: "http://localhost:20128",
      NINE_ROUTER_API_KEY: "local-key",
      SCRAPE_AI_MODEL: "approved-model",
    });
    expect(configured).toMatchObject({
      NINE_ROUTER_URL: "http://localhost:20128",
      NINE_ROUTER_API_KEY: "local-key",
      SCRAPE_AI_MODEL: "approved-model",
    });
  });

  it("accepts Google credentials only when both values are set", () => {
    const configured = parseServerEnv({
      ...validEnv,
      GOOGLE_CLIENT_ID: "client-id",
      GOOGLE_CLIENT_SECRET: "client-secret",
    });
    expect(configured.GOOGLE_CLIENT_ID).toBe("client-id");
    expect(configured.GOOGLE_CLIENT_SECRET).toBe("client-secret");

    const error = captureEnvError({ ...validEnv, GOOGLE_CLIENT_ID: "client-id" });
    expect(error.code).toBe("ENV_CONFIGURATION_ERROR");
    expect(error.message).toContain("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET");
  });

  it("validates Midtrans key pairing and production key safety", () => {
    const validMidtrans = parseServerEnv({
      ...validEnv,
      MIDTRANS_ENVIRONMENT: "sandbox",
      MIDTRANS_SERVER_KEY: "SB-Mid-server-test",
      MIDTRANS_CLIENT_KEY: "SB-Mid-client-test",
    });
    expect(validMidtrans.MIDTRANS_ENVIRONMENT).toBe("sandbox");

    expect(
      captureEnvError({
        ...validEnv,
        MIDTRANS_SERVER_KEY: "SB-Mid-server-test",
      }).message,
    ).toContain("MIDTRANS_SERVER_KEY and MIDTRANS_CLIENT_KEY");

    expect(
      captureEnvError({
        ...validEnv,
        MIDTRANS_ENVIRONMENT: "production",
        MIDTRANS_SERVER_KEY: "SB-Mid-server-test",
        MIDTRANS_CLIENT_KEY: "SB-Mid-client-test",
      }).message,
    ).toContain("Sandbox Midtrans keys cannot be used when MIDTRANS_ENVIRONMENT=production");
  });

  it("reports explicit errors for missing required variables", () => {
    const error = captureEnvError({
      ...validEnv,
      BETTER_AUTH_URL: undefined,
      DATABASE_URL: undefined,
      BETTER_AUTH_SECRET: undefined,
    });

    expect(error.message).toContain("BETTER_AUTH_URL is required");
    expect(error.message).toContain("DATABASE_URL is required");
    expect(error.message).toContain("BETTER_AUTH_SECRET is required");
  });

  it("rejects weak secrets and invalid URLs", () => {
    const shortSecret = captureEnvError({ ...validEnv, BETTER_AUTH_SECRET: "short" });
    expect(shortSecret.message).toContain("BETTER_AUTH_SECRET must be at least 32 characters");

    const badAuthUrl = captureEnvError({
      ...validEnv,
      BETTER_AUTH_URL: "http://localhost:3000/app",
    });
    expect(badAuthUrl.message).toContain("BETTER_AUTH_URL must be a valid http(s) origin");

    const badDatabaseUrl = captureEnvError({
      ...validEnv,
      DATABASE_URL: "mysql://localhost/crawlsel",
    });
    expect(badDatabaseUrl.message).toContain("DATABASE_URL must be a valid postgres");

    const badTestUrl = captureEnvError({ ...validEnv, DATABASE_URL_TEST: "not-a-url" });
    expect(badTestUrl.message).toContain("DATABASE_URL_TEST must be a valid postgres");
  });

  it("requires an isolated integration test database", () => {
    const testDatabaseUrl = getTestDatabaseUrl();
    expect(testDatabaseUrl).not.toBe(process.env.DATABASE_URL);
    expect(testDatabaseUrl).toMatch(/^postgres(ql)?:\/\//);
  });
});
