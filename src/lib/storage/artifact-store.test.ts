import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { artifactKey, assertSafeArtifactKey } from "~/lib/storage/artifact-store";
import { FileSystemArtifactStore } from "~/lib/storage/fs-store";
import { R2ArtifactStore } from "~/lib/storage/r2-store";

const temporaryDirectories: string[] = [];

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), "crawlsel-artifacts-"));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  while (temporaryDirectories.length > 0) {
    const directory = temporaryDirectories.pop();
    if (directory) await rm(directory, { recursive: true, force: true });
  }
});

describe("artifact keys", () => {
  it("builds owner-scoped keys and rejects traversal, absolute, empty and control keys", () => {
    expect(artifactKey("user-1", "scrape-1", "html", "artifact-1", "html")).toBe(
      "user-1/scrape-1/html/artifact-1.html",
    );
    for (const key of [
      "",
      "../etc/passwd",
      "user/../../etc",
      "/absolute/path",
      "a//b",
      "a/./b",
      "a\\b",
      "a/\u0000b",
      `a/${"x".repeat(600)}`,
    ]) {
      expect(() => assertSafeArtifactKey(key), key).toThrow(/Invalid artifact storage key/);
    }
  });
});

describe("filesystem artifact store", () => {
  it("round-trips content and metadata, lists prefixes, and deletes idempotently", async () => {
    const directory = await temporaryDirectory();
    const store = new FileSystemArtifactStore(directory);
    const key = artifactKey("user-1", "scrape-1", "screenshot", "artifact-1", "jpg");
    await store.put({
      key,
      body: new TextEncoder().encode("jpeg-bytes"),
      contentType: "image/jpeg",
    });
    expect(await store.get(key)).toEqual({
      body: new TextEncoder().encode("jpeg-bytes"),
      contentType: "image/jpeg",
    });
    expect(
      await store.get(artifactKey("user-1", "scrape-1", "screenshot", "missing", "jpg")),
    ).toBeNull();
    expect(await store.list("user-1/scrape-1/screenshot", 10)).toEqual([key]);
    await store.delete(key);
    expect(await store.get(key)).toBeNull();
    await store.delete(key);
  });

  it("never overwrites an existing key and refuses escaping paths", async () => {
    const directory = await temporaryDirectory();
    const store = new FileSystemArtifactStore(directory);
    const key = artifactKey("user-1", "scrape-1", "html", "artifact-1", "html");
    await store.put({ key, body: new TextEncoder().encode("one"), contentType: "text/html" });
    await expect(
      store.put({ key, body: new TextEncoder().encode("two"), contentType: "text/html" }),
    ).rejects.toThrow(/already exists/);
    expect((await store.get(key))?.body).toEqual(new TextEncoder().encode("one"));
    await expect(store.get("../outside.txt")).rejects.toThrow(/Invalid artifact storage key/);
    await expect(store.get("user-1/../../outside.txt")).rejects.toThrow(
      /Invalid artifact storage key/,
    );
  });
});

describe("R2 artifact store (SigV4 over S3 API)", () => {
  function fakeFetch(handler: (url: string, method: string) => Response) {
    const calls: Array<{ url: string; method: string; headers: Headers }> = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(String(input), init);
      calls.push({ url: request.url, method: request.method, headers: request.headers });
      return handler(request.url, request.method);
    }) as typeof fetch;
    return { fetchImpl, calls };
  }

  const options = {
    endpoint: "https://account.r2.cloudflarestorage.com",
    bucket: "crawlsel-artifacts",
    accessKeyId: "AKIDEXAMPLE",
    secretAccessKey: "secret",
    region: "auto",
  };

  it("propagates a cancelled artifact read through the signed request", async () => {
    const controller = new AbortController();
    const reason = new Error("fixture disconnected");
    const fetchImpl: typeof fetch = async (input) => {
      if (!(input instanceof Request)) throw new Error("Expected a signed Request");
      expect(input.signal.aborted).toBe(false);
      controller.abort(reason);
      input.signal.throwIfAborted();
      throw new Error("Expected the signed request to be aborted");
    };
    const store = new R2ArtifactStore({ ...options, fetchImpl });
    const key = artifactKey("user-1", "scrape-1", "html", "artifact-1", "html");
    await expect(store.get(key, controller.signal)).rejects.toBe(reason);
  });

  it("signs put/get/delete requests and encodes key segments", async () => {
    const { fetchImpl, calls } = fakeFetch((url, method) => {
      if (url.includes("missing")) return new Response(null, { status: 404 });
      if (method === "GET") {
        return new Response("html-body", {
          status: 200,
          headers: { "content-type": "text/html" },
        });
      }
      return new Response(null, { status: 200 });
    });
    const store = new R2ArtifactStore({ ...options, fetchImpl });
    const key = artifactKey("user-1", "scrape-1", "html", "artifact-1", "html");
    await store.put({ key, body: new TextEncoder().encode("html-body"), contentType: "text/html" });
    expect(await store.get(key)).toEqual({
      body: new TextEncoder().encode("html-body"),
      contentType: "text/html",
    });
    expect(
      await store.get(artifactKey("user-1", "scrape-1", "html", "missing", "html")),
    ).toBeNull();
    await store.delete(key);
    expect(calls).toHaveLength(4);
    expect(calls[0]?.url).toBe(
      "https://account.r2.cloudflarestorage.com/crawlsel-artifacts/user-1/scrape-1/html/artifact-1.html",
    );
    expect(calls.map((call) => call.method)).toEqual(["PUT", "GET", "GET", "DELETE"]);
    const authorization = calls[0]?.headers.get("authorization");
    expect(authorization).toContain("AWS4-HMAC-SHA256");
    expect(authorization).toContain("Credential=AKIDEXAMPLE/");
    expect(authorization).toContain("/s3/aws4_request");
    expect(calls[0]?.headers.get("x-amz-content-sha256")).toBeTruthy();
  });

  it("lists a bounded prefix and decodes XML keys", async () => {
    const { fetchImpl, calls } = fakeFetch(
      () =>
        new Response(
          `<?xml version="1.0"?><ListBucketResult>
            <Contents><Key>user-1/scrape-1/html/artifact-1.html</Key></Contents>
            <Contents><Key>user-1/scrape-1/html/artifact-2.html</Key></Contents>
            <Contents><Key>../evil</Key></Contents>
          </ListBucketResult>`,
          { status: 200 },
        ),
    );
    const store = new R2ArtifactStore({ ...options, fetchImpl });
    expect(await store.list("user-1/scrape-1/html", 2)).toEqual([
      "user-1/scrape-1/html/artifact-1.html",
      "user-1/scrape-1/html/artifact-2.html",
    ]);
    const url = new URL(calls[0]?.url ?? "");
    // ListObjectsV2 targets the bucket root, never an object key path.
    expect(url.pathname).toBe("/crawlsel-artifacts");
    expect(url.searchParams.get("list-type")).toBe("2");
    expect(url.searchParams.get("prefix")).toBe("user-1/scrape-1/html/");
    expect(url.searchParams.get("max-keys")).toBe("2");
  });

  it("rejects insecure endpoints and surfaces non-404 storage failures", async () => {
    expect(
      () =>
        new R2ArtifactStore({
          ...options,
          endpoint: "http://account.r2.cloudflarestorage.com",
        }),
    ).toThrow(/https/);
    const { fetchImpl } = fakeFetch(() => new Response(null, { status: 500 }));
    const store = new R2ArtifactStore({ ...options, fetchImpl });
    await expect(
      store.put({
        key: artifactKey("user-1", "scrape-1", "html", "artifact-1", "html"),
        body: new TextEncoder().encode("x"),
        contentType: "text/html",
      }),
    ).rejects.toThrow(/HTTP 500/);
  });
});
