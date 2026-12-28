import { type Browser, chromium } from "playwright";
import { ExtractionError } from "~/lib/errors";
import type { BrowserLease, BrowserProvider } from "./provider";

export interface LocalBrowserProviderOptions {
  headless?: boolean;
  launchTimeoutMs?: number;
}

/**
 * Local Chromium provider. One browser is launched lazily and reused across
 * leases; each lease gets its own isolated context from the caller. The browser
 * is closed on worker shutdown through `close()`.
 */
export class LocalChromiumProvider implements BrowserProvider {
  readonly name = "local" as const;
  private browserPromise: Promise<Browser> | null = null;
  private readonly headless: boolean;
  private readonly launchTimeoutMs: number;

  constructor(options: LocalBrowserProviderOptions = {}) {
    this.headless = options.headless ?? true;
    this.launchTimeoutMs = options.launchTimeoutMs ?? 30_000;
  }

  private async launch(): Promise<Browser> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const launch = chromium.launch({
        headless: this.headless,
        args: ["--disable-dev-shm-usage", "--disable-background-networking", "--no-first-run"],
      });
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new ExtractionError(
              "CAPTURE_FAILED",
              "The local browser did not start within the time limit.",
              { failureReason: "browser-init" },
            ),
          );
        }, this.launchTimeoutMs);
        timer.unref?.();
      });
      const browser = await Promise.race([launch, timeout]);
      browser.once("disconnected", () => {
        // Clear stale references so the next lease relaunches Chromium.
        void this.browserPromise?.then((current) => {
          if (current === browser) this.browserPromise = null;
        });
      });
      return browser;
    } catch (error) {
      this.browserPromise = null;
      if (error instanceof ExtractionError) throw error;
      throw new ExtractionError("CAPTURE_FAILED", "The local browser could not start.", {
        cause: error,
        failureReason: "browser-init",
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private getBrowser(): Promise<Browser> {
    if (!this.browserPromise) {
      this.browserPromise = this.launch().catch((error: unknown) => {
        this.browserPromise = null;
        throw error;
      });
    }
    return this.browserPromise;
  }

  async acquire(): Promise<BrowserLease> {
    let browser = await this.getBrowser();
    if (!browser.isConnected()) {
      this.browserPromise = null;
      browser = await this.getBrowser();
    }
    return {
      provider: "local",
      browser,
      // The shared browser stays open for the next job; contexts close per job.
      release: async () => undefined,
    };
  }

  async close(): Promise<void> {
    const pending = this.browserPromise;
    this.browserPromise = null;
    if (!pending) return;
    const browser = await pending.catch(() => null);
    await browser?.close().catch(() => undefined);
  }
}
