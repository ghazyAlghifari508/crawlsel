import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { SCRAPE_ARTIFACT_CAPABILITY_TTL_MS } from "~/features/scrape/types/limits";

export interface ArtifactCapabilityClaims {
  userId: string;
  scrapeId: string;
  artifactId: string;
  expiresAt: number;
}

const TOKEN_VERSION = "v1";

function signature(secret: string, claims: ArtifactCapabilityClaims): string {
  return createHmac("sha256", secret)
    .update(
      `${TOKEN_VERSION}.${claims.userId}.${claims.scrapeId}.${claims.artifactId}.${claims.expiresAt}`,
    )
    .digest("base64url");
}

export function createArtifactCapability(
  secret: string,
  claims: Omit<ArtifactCapabilityClaims, "expiresAt">,
  now: number = Date.now(),
): { token: string; expiresAt: number } {
  if (secret.length < 32) {
    throw new Error("Artifact capability secret must be at least 32 characters.");
  }
  const expiresAt = now + SCRAPE_ARTIFACT_CAPABILITY_TTL_MS;
  const full: ArtifactCapabilityClaims = { ...claims, expiresAt };
  const payload = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  return { token: `${payload}.${signature(secret, full)}`, expiresAt };
}

export function verifyArtifactCapability(
  secret: string,
  token: string,
  expected: Omit<ArtifactCapabilityClaims, "expiresAt">,
  now: number = Date.now(),
): ArtifactCapabilityClaims | null {
  const separator = token.lastIndexOf(".");
  if (separator <= 0) return null;
  const payload = token.slice(0, separator);
  const provided = Buffer.from(token.slice(separator + 1), "base64url");
  let claims: ArtifactCapabilityClaims;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof (parsed as ArtifactCapabilityClaims).userId !== "string" ||
      typeof (parsed as ArtifactCapabilityClaims).scrapeId !== "string" ||
      typeof (parsed as ArtifactCapabilityClaims).artifactId !== "string" ||
      typeof (parsed as ArtifactCapabilityClaims).expiresAt !== "number"
    ) {
      return null;
    }
    claims = parsed as ArtifactCapabilityClaims;
  } catch {
    return null;
  }
  const expectedSignature = Buffer.from(signature(secret, claims), "base64url");
  if (
    provided.length !== expectedSignature.length ||
    !timingSafeEqual(provided, expectedSignature)
  ) {
    return null;
  }
  if (
    claims.userId !== expected.userId ||
    claims.scrapeId !== expected.scrapeId ||
    claims.artifactId !== expected.artifactId
  ) {
    return null;
  }
  if (claims.expiresAt <= now) {
    return null;
  }
  return claims;
}

export function artifactEtag(sha256: string): string {
  return `"${createHash("sha256").update(sha256).digest("hex").slice(0, 32)}"`;
}
