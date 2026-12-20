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
