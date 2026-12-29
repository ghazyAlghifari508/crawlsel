import { constants } from "node:fs";
import { mkdir, open, readdir, readFile, realpath, rm, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  type ArtifactGetResult,
  type ArtifactPutInput,
  type ArtifactStore,
  assertSafeArtifactKey,
} from "./artifact-store";

const CONTENT_TYPE_META_SUFFIX = ".meta";

/**
 * Local filesystem artifact store for development and tests.
 *
 * Path safety: keys are validated segment-by-segment, the resolved target must
 * stay inside the configured root (checked again against the real path after
 * symlink resolution of the parent directory), and files are written with
 * exclusive flags so an existing file can never be silently overwritten.
 */
export class FileSystemArtifactStore implements ArtifactStore {
  readonly name = "fs" as const;
  private readonly root: string;

  constructor(rootDirectory: string) {
    if (!rootDirectory.trim()) {
      throw new Error("Local artifact directory is required.");
    }
    this.root = path.resolve(rootDirectory);
  }

  private async resolveInside(key: string): Promise<string> {
    assertSafeArtifactKey(key);
    const target = path.resolve(this.root, key);
    if (target !== this.root && !target.startsWith(`${this.root}${path.sep}`)) {
      throw new Error("Artifact path escapes the storage root.");
    }
    await mkdir(path.dirname(target), { recursive: true });
    const realRoot = await realpath(this.root).catch(async () => {
      await mkdir(this.root, { recursive: true });
      return realpath(this.root);
    });
    const realParent = await realpath(path.dirname(target));
    if (realParent !== realRoot && !realParent.startsWith(`${realRoot}${path.sep}`)) {
      throw new Error("Artifact path escapes the storage root.");
    }
    return path.join(realParent, path.basename(target));
  }

  async put(input: ArtifactPutInput): Promise<void> {
    const target = await this.resolveInside(input.key);
    const handle = await open(target, "wx", 0o600).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "EEXIST") {
        throw new Error("Artifact key already exists.");
      }
      throw error;
    });
    try {
      await handle.writeFile(input.body);
      await handle.sync();
    } catch (error) {
      await handle.close().catch(() => undefined);
      await rm(target, { force: true }).catch(() => undefined);
      throw error;
    }
    await handle.close();
    await writeFile(`${target}${CONTENT_TYPE_META_SUFFIX}`, input.contentType, {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    }).catch(async (error: NodeJS.ErrnoException) => {
      await rm(target, { force: true }).catch(() => undefined);
      if (error.code === "EEXIST") {
        throw new Error("Artifact metadata already exists.");
      }
      throw error;
    });
  }

  async get(key: string, signal?: AbortSignal): Promise<ArtifactGetResult | null> {
    signal?.throwIfAborted();
    const target = await this.resolveInside(key);
    const readOptions = signal ? { signal } : {};
    try {
      const [body, contentType] = await Promise.all([
        readFile(target, { flag: constants.O_RDONLY, ...readOptions }),
        readFile(`${target}${CONTENT_TYPE_META_SUFFIX}`, { encoding: "utf8", ...readOptions }),
      ]);
      return { body: new Uint8Array(body), contentType: contentType.trim() };
    } catch (error) {
      if (signal?.aborted && error instanceof Error && error.cause === signal.reason) {
        throw signal.reason;
      }
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    const target = await this.resolveInside(key);
    await Promise.all([
      unlink(target).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      }),
      unlink(`${target}${CONTENT_TYPE_META_SUFFIX}`).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      }),
    ]);
  }

  async list(prefix: string, limit: number): Promise<string[]> {
    assertSafeArtifactKey(prefix);
    const directory = await this.resolveInside(prefix);
    const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
    return entries
      .filter((entry) => entry.isFile() && !entry.name.endsWith(CONTENT_TYPE_META_SUFFIX))
      .slice(0, Math.max(0, limit))
      .map((entry) => `${prefix}/${entry.name}`);
  }
}
