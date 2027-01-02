import { type Browser, chromium } from "playwright";
import { ExtractionError, parseRetryAfterSeconds } from "~/lib/errors";
import type { BrowserLease, BrowserProvider } from "./provider";

const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";

export type CdpConnector = (
  endpoint: string,
  options: { headers: Record<string, string> },
) => Promise<Browser>;

export interface CloudflareBrowserProviderOptions {
  accountId: string;
  apiToken: string;
  /** Session idle time in milliseconds, at most 20 minutes per Cloudflare limits. */
  keepAliveMs?: number;
  connectTimeoutMs?: number;
  /** Test seam for the Cloudflare control-plane calls. */
  fetchImpl?: typeof fetch;
  /** Test seam for the CDP connection. */
  connect?: CdpConnector;
}

interface CloudflareSession {
  sessionId: string;
  webSocketDebuggerUrl: string;
}

interface CloudflareSessionResponse {
  success?: boolean;
  /** Live devtools endpoint returns a flat payload. */
  sessionId?: unknown;
  webSocketDebuggerUrl?: unknown;
  result?: { sessionId?: unknown; webSocketDebuggerUrl?: unknown };
  errors?: Array<{ message?: unknown }>;
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Cloudflare Browser Run provider over CDP.
 *
 * Flow verified against the official docs: acquire a session with
 * `POST /devtools/browser`, connect with `chromium.connectOverCDP`, and close
 * with `DELETE /devtools/browser/{sessionId}`. Capacity and connection failures
 * are classified as system errors, never as website failures. The provider
 * never falls back to local execution.
 */
export class CloudflareBrowserProvider implements BrowserProvider {
  readonly name = "cloudflare" as const;
  private readonly accountId: string;
  private readonly apiToken: string;
  private readonly keepAliveMs: number;
  private readonly connectTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly connect: CdpConnector;

  constructor(options: CloudflareBrowserProviderOptions) {
    this.accountId = options.accountId;
    this.apiToken = options.apiToken;
    this.keepAliveMs = Math.min(options.keepAliveMs ?? 60_000, 20 * 60_000);
    this.connectTimeoutMs = options.connectTimeoutMs ?? 30_000;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.connect =
      options.connect ??
      ((endpoint, connectOptions) =>
        chromium.connectOverCDP(endpoint, { headers: connectOptions.headers }));
  }

  private async request(path: string, method: "POST" | "DELETE"): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.connectTimeoutMs);
    timer.unref?.();
    try {
      return await this.fetchImpl(`${CLOUDFLARE_API}/accounts/${this.accountId}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.apiToken}`,
          "Content-Type": "application/json",
        },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async acquireSession(): Promise<CloudflareSession> {
    let response: Response;
    try {
      response = await this.request(
        `/browser-run/devtools/browser?keep_alive=${this.keepAliveMs}`,
        "POST",
      );
    } catch (error) {
      throw new ExtractionError(
        "CAPTURE_FAILED",
        "The remote browser session could not be requested.",
        { cause: error, failureReason: "browser-init" },
      );
    }
    if (response.status === 429) {
      const retryAfter = parseRetryAfterSeconds(response.headers.get("retry-after"));
      throw new ExtractionError(
        "BROWSER_CAPACITY",
        "The remote browser provider has no available capacity right now.",
        retryAfter === undefined ? {} : { retryAfterSeconds: retryAfter },
      );
    }
    if (!response.ok) {
      throw new ExtractionError(
        "CAPTURE_FAILED",
        `The remote browser session request failed with HTTP ${response.status}.`,
        { httpStatus: response.status, failureReason: "browser-init" },
      );
    }
    let payload: CloudflareSessionResponse;
    try {
      payload = (await response.json()) as CloudflareSessionResponse;
    } catch (error) {
      throw new ExtractionError(
        "CAPTURE_FAILED",
        "The remote browser session response was not valid JSON.",
        { cause: error, failureReason: "browser-init" },
      );
    }
    const sessionId = readString(payload.result?.sessionId) ?? readString(payload.sessionId);
    const webSocketDebuggerUrl =
      readString(payload.result?.webSocketDebuggerUrl) ?? readString(payload.webSocketDebuggerUrl);
    if (payload.success === false || !sessionId || !webSocketDebuggerUrl) {
      throw new ExtractionError(
        "CAPTURE_FAILED",
        "The remote browser provider did not return a usable session.",
        { failureReason: "browser-init" },
      );
    }
    if (!/^wss:\/\//.test(webSocketDebuggerUrl)) {
      throw new ExtractionError(
        "CAPTURE_FAILED",
        "The remote browser session endpoint is not a secure WebSocket URL.",
        { failureReason: "browser-init" },
      );
    }
    return { sessionId, webSocketDebuggerUrl };
  }

  private async releaseSession(sessionId: string): Promise<void> {
    await this.request(
      `/browser-run/devtools/browser/${encodeURIComponent(sessionId)}`,
      "DELETE",
    ).catch(() => undefined);
  }

  async acquire(): Promise<BrowserLease> {
    const session = await this.acquireSession();
    let browser: Browser;
    let timer: NodeJS.Timeout | undefined;
    let timedOut = false;
    try {
      const connectPromise = this.connect(session.webSocketDebuggerUrl, {
        headers: { Authorization: `Bearer ${this.apiToken}` },
      });
      // Close any connection that resolves after the timeout fires.
      void connectPromise
        .then((lateBrowser) => {
          if (timedOut) return lateBrowser.close().catch(() => undefined);
          return undefined;
        })
        .catch(() => undefined);
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          reject(new Error("Remote browser CDP connection timed out."));
        }, this.connectTimeoutMs);
        timer.unref?.();
      });
      browser = await Promise.race([connectPromise, timeoutPromise]);
    } catch (error) {
      await this.releaseSession(session.sessionId);
      throw new ExtractionError(
        "CAPTURE_FAILED",
        "The remote browser session could not be connected over CDP.",
        { cause: error, failureReason: "browser-init" },
      );
    } finally {
      clearTimeout(timer);
    }
    let released = false;
    return {
      provider: "cloudflare",
      browser,
      release: async () => {
        if (released) return;
        released = true;
        await browser.close().catch(() => undefined);
        await this.releaseSession(session.sessionId);
      },
    };
  }

  async close(): Promise<void> {
    // Sessions are released per lease; there is no provider-level browser.
  }
}
