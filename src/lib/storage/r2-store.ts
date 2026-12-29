import { AwsClient } from "aws4fetch";
import {
  type ArtifactGetResult,
  type ArtifactPutInput,
  type ArtifactStore,
  assertSafeArtifactKey,
} from "./artifact-store";

export interface R2StoreOptions {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Test seam; production uses global fetch. */
  fetchImpl?: typeof fetch;
}

const LIST_LIMIT_MAX = 1000;

/**
 * Private Cloudflare R2 artifact store over the S3-compatible API.
 *
 * All requests are SigV4-signed server-side; the bucket must stay private. Keys
 * share the same validation as the filesystem adapter, so a database row can
 * never address an object outside the configured bucket prefix.
 */
export class R2ArtifactStore implements ArtifactStore {
  readonly name = "r2" as const;
  private readonly endpoint: URL;
  private readonly bucket: string;
  private readonly client: AwsClient;
  private readonly fetchImpl: typeof fetch;

  constructor(options: R2StoreOptions) {
    const endpoint = new URL(options.endpoint);
    if (endpoint.protocol !== "https:") {
      throw new Error("R2_ENDPOINT must use https.");
    }
    if (!options.bucket.trim() || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(options.bucket)) {
      throw new Error("R2_BUCKET_NAME is not a valid bucket name.");
    }
    this.endpoint = endpoint;
    this.bucket = options.bucket;
    this.client = new AwsClient({
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      service: "s3",
      region: "auto",
    });
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private objectUrl(key: string): string {
    assertSafeArtifactKey(key);
    const base = new URL(this.endpoint.href);
    const prefix = base.pathname.replace(/\/+$/, "");
    base.pathname = `${prefix}/${encodeURIComponent(this.bucket)}/${key
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/")}`;
    return base.href;
  }

  private async send(url: string, init: RequestInit): Promise<Response> {
    const request = await this.client.sign(url, init);
    return this.fetchImpl(request);
  }

  async put(input: ArtifactPutInput): Promise<void> {
    const response = await this.send(this.objectUrl(input.key), {
      method: "PUT",
      headers: { "content-type": input.contentType },
      body: new Blob([new Uint8Array(input.body)], { type: input.contentType }),
    });
    if (!response.ok) {
      throw new Error(`R2 put failed with HTTP ${response.status}.`);
    }
  }

  async get(key: string, signal?: AbortSignal): Promise<ArtifactGetResult | null> {
    signal?.throwIfAborted();
    const response = await this.send(this.objectUrl(key), {
      method: "GET",
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
    }
    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new Error(`R2 get failed with HTTP ${response.status}.`);
    }
    const contentType = response.headers.get("content-type") ?? "application/octet-stream";
    return {
      body: new Uint8Array(await response.arrayBuffer()),
      contentType,
    };
  }

  async delete(key: string): Promise<void> {
    const response = await this.send(this.objectUrl(key), { method: "DELETE" });
    if (!response.ok && response.status !== 404) {
      throw new Error(`R2 delete failed with HTTP ${response.status}.`);
    }
  }

  async list(prefix: string, limit: number): Promise<string[]> {
    assertSafeArtifactKey(prefix);
    // ListObjectsV2 is a bucket-level operation: the prefix belongs in the
    // query string, never in the request path.
    const url = new URL(this.endpoint.href);
    const basePath = url.pathname.replace(/\/+$/, "");
    url.pathname = `${basePath}/${encodeURIComponent(this.bucket)}`;
    url.searchParams.set("list-type", "2");
    url.searchParams.set("prefix", `${prefix}/`);
    url.searchParams.set("max-keys", String(Math.min(Math.max(limit, 1), LIST_LIMIT_MAX)));
    const response = await this.send(url.href, { method: "GET" });
    if (!response.ok) {
      throw new Error(`R2 list failed with HTTP ${response.status}.`);
    }
    const xml = await response.text();
    return [...xml.matchAll(/<Key>([\s\S]*?)<\/Key>/g)]
      .map((match) => decodeXml(match[1] ?? ""))
      .filter((key) => {
        try {
          assertSafeArtifactKey(key);
          return true;
        } catch {
          return false;
        }
      })
      .slice(0, limit);
  }
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}
