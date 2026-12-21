import type { ServerEnv } from "~/config/env.server";
import type { PublicPaymentClientConfig } from "~/features/billing/types";

export interface MidtransConfig {
  readonly configured: boolean;
  readonly environment: "sandbox" | "production";
  readonly serverKey: string;
  readonly clientKey: string;
  readonly snapBaseUrl: string;
  readonly coreApiBaseUrl: string;
  readonly snapJsUrl: string;
}

export function resolveMidtransConfig(
  env: Pick<ServerEnv, "MIDTRANS_ENVIRONMENT" | "MIDTRANS_SERVER_KEY" | "MIDTRANS_CLIENT_KEY">,
): MidtransConfig {
  const environment = env.MIDTRANS_ENVIRONMENT;
  const serverKey = env.MIDTRANS_SERVER_KEY.trim();
  const clientKey = env.MIDTRANS_CLIENT_KEY.trim();
  const configured = serverKey.length > 0 && clientKey.length > 0;
  const snapBaseUrl =
    environment === "production" ? "https://app.midtrans.com" : "https://app.sandbox.midtrans.com";
  const coreApiBaseUrl =
    environment === "production" ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com";

  return {
    configured,
    environment,
    serverKey,
    clientKey,
    snapBaseUrl,
    coreApiBaseUrl,
    snapJsUrl: `${snapBaseUrl}/snap/snap.js`,
  };
}

export function toPublicPaymentClientConfig(config: MidtransConfig): PublicPaymentClientConfig {
  return {
    configured: config.configured,
    environment: config.environment,
    clientKey: config.configured ? config.clientKey : null,
    snapJsUrl: config.configured ? config.snapJsUrl : null,
  };
}
