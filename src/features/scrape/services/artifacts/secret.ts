import { createHmac } from "node:crypto";

/**
 * Resolves the HMAC secret for artifact capabilities. A dedicated secret is
 * preferred; otherwise a capability-only key is derived from the auth secret so
 * the two purposes never share raw key material.
 */
export function resolveArtifactCapabilitySecret(env: {
  ARTIFACT_CAPABILITY_SECRET: string;
  BETTER_AUTH_SECRET: string;
}): string {
  if (env.ARTIFACT_CAPABILITY_SECRET.length > 0) {
    return env.ARTIFACT_CAPABILITY_SECRET;
  }
  return createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update("crawlsel/artifact-capability/v1")
    .digest("base64url");
}
