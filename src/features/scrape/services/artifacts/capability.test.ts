import { describe, expect, it } from "vitest";
import {
  artifactEtag,
  createArtifactCapability,
  verifyArtifactCapability,
} from "~/features/scrape/services/artifacts/capability";

const secret = "test-secret-value-that-is-long-enough-1234567890";
const claims = { userId: "user-1", scrapeId: "scrape-1", artifactId: "artifact-1" };

describe("artifact capability tokens", () => {
  it("round-trips valid claims and rejects mismatched, tampered, expired tokens", () => {
    const { token, expiresAt } = createArtifactCapability(secret, claims, 1_000);
    expect(verifyArtifactCapability(secret, token, claims, 1_000)).toMatchObject({
      ...claims,
      expiresAt,
    });
    expect(
      verifyArtifactCapability(secret, token, { ...claims, artifactId: "artifact-2" }, 1_000),
    ).toBeNull();
    expect(
      verifyArtifactCapability("another-secret-value-that-is-32-chars!!", token, claims, 1_000),
    ).toBeNull();
    const tampered = `${token.slice(0, -2)}xx`;
    expect(verifyArtifactCapability(secret, tampered, claims, 1_000)).toBeNull();
    expect(verifyArtifactCapability(secret, token, claims, expiresAt)).toBeNull();
    expect(verifyArtifactCapability(secret, "not-a-token", claims, 1_000)).toBeNull();
    expect(
      verifyArtifactCapability(
        secret,
        `${Buffer.from("{}").toString("base64url")}.sig`,
        claims,
        1_000,
      ),
    ).toBeNull();
  });

  it("requires a strong secret and derives a stable weak etag", () => {
    expect(() => createArtifactCapability("short", claims, 1_000)).toThrow(/at least 32/);
    const sha = "a".repeat(64);
    expect(artifactEtag(sha)).toBe(artifactEtag(sha));
    expect(artifactEtag(sha)).toMatch(/^"[0-9a-f]{32}"$/);
    expect(artifactEtag(sha)).not.toBe(artifactEtag("b".repeat(64)));
  });
});
