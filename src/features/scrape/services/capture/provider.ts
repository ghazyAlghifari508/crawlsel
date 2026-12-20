import type { Browser } from "playwright";

export interface BrowserLease {
  readonly provider: "local" | "cloudflare";
  readonly browser: Browser;
  release(): Promise<void>;
}

export interface BrowserProvider {
  readonly name: "local" | "cloudflare";
  /** Acquire a browser lease. Throws ExtractionError("BROWSER_CAPACITY") when unavailable. */
  acquire(): Promise<BrowserLease>;
  /** Release provider-level resources (a shared local browser, for example). */
  close(): Promise<void>;
}
