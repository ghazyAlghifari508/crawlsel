import type { ServerEnv } from "~/config/env.server";
import type { ArtifactStore } from "~/lib/storage/artifact-store";
import { FileSystemArtifactStore } from "~/lib/storage/fs-store";
import { R2ArtifactStore } from "~/lib/storage/r2-store";

export type ArtifactStoreConfig =
  | { kind: "fs"; directory: string }
  | {
      kind: "r2";
      endpoint: string;
      bucket: string;
      accessKeyId: string;
      secretAccessKey: string;
      fetchImpl?: typeof fetch;
    };

export function resolveArtifactStoreConfig(env: ServerEnv): ArtifactStoreConfig {
  if (env.SCRAPE_ARTIFACT_STORE === "r2") {
    return {
      kind: "r2",
      endpoint: env.R2_ENDPOINT,
      bucket: env.R2_BUCKET_NAME,
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    };
  }
  return { kind: "fs", directory: env.SCRAPE_ARTIFACT_DIR };
}

export function createArtifactStore(config: ArtifactStoreConfig): ArtifactStore {
  if (config.kind === "r2") {
    return new R2ArtifactStore({
      endpoint: config.endpoint,
      bucket: config.bucket,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      ...(config.fetchImpl ? { fetchImpl: config.fetchImpl } : {}),
    });
  }
  return new FileSystemArtifactStore(config.directory);
}
