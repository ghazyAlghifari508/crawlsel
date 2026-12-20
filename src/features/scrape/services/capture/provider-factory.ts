import { CloudflareBrowserProvider } from "./cloudflare-provider";
import { LocalChromiumProvider } from "./local-provider";
import type { BrowserProvider } from "./provider";

type BrowserProviderMode = "local" | "cloudflare";

interface CloudflareProviderConfig {
  accountId: string;
  apiToken: string;
  keepAliveMs?: number;
  fetchImpl?: typeof fetch;
  connect?: (endpoint: string) => Promise<import("playwright").Browser>;
}

export interface BrowserProviderConfig {
  mode: BrowserProviderMode;
  cloudflare?: CloudflareProviderConfig;
}

export function resolveBrowserProviderConfig(raw: {
  mode: string;
  accountId: string;
  apiToken: string;
}): BrowserProviderConfig {
  if (raw.mode === "local") {
    return { mode: "local" };
  }
  if (raw.mode === "cloudflare") {
    if (!raw.accountId || !raw.apiToken) {
      throw new Error(
        "Cloudflare browser provider requires CF_ACCOUNT_ID and CF_BROWSER_RUN_API_TOKEN.",
      );
    }
    return {
      mode: "cloudflare",
      cloudflare: { accountId: raw.accountId, apiToken: raw.apiToken },
    };
  }
  throw new Error(`Unsupported browser provider mode: ${raw.mode}`);
}

export function createBrowserProvider(config: BrowserProviderConfig): BrowserProvider {
  if (config.mode === "local") {
    return new LocalChromiumProvider();
  }
  if (!config.cloudflare) {
    throw new Error("Cloudflare browser provider configuration is missing.");
  }
  return new CloudflareBrowserProvider(config.cloudflare);
}

export type { BrowserProvider } from "./provider";
