import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { getServerEnv } from "~/config/env.server";
import { resolveMidtransConfig } from "~/features/payments/config";
import {
  buildSecurityHeaders,
  paymentRouteSecurityPolicies,
  resolveDefaultCacheControl,
  scrapeRouteSecurityPolicies,
} from "~/lib/security-headers";

const securityHeadersMiddleware = createMiddleware().server(async ({ next, pathname, request }) => {
  const result = await next();
  const isProduction = process.env.NODE_ENV === "production";
  const midtrans = resolveMidtransConfig(getServerEnv());
  const routePolicies = [
    ...scrapeRouteSecurityPolicies(pathname),
    ...(midtrans.configured
      ? paymentRouteSecurityPolicies(pathname, {
          isProduction,
          snapOrigin: midtrans.snapBaseUrl,
          coreApiOrigin: midtrans.coreApiBaseUrl,
        })
      : []),
  ];
  const headers = buildSecurityHeaders(pathname, {
    isProduction,
    requestUrl: request.url,
    routePolicies,
  });

  for (const [name, value] of headers) {
    result.response.headers.set(name, value);
  }
  if (!result.response.headers.has("Cache-Control")) {
    const defaultCacheControl = resolveDefaultCacheControl(pathname);
    if (defaultCacheControl) {
      result.response.headers.set("Cache-Control", defaultCacheControl);
    }
  }

  return result;
});

const csrfMiddleware = createCsrfMiddleware({
  filter: ({ handlerType, pathname, request }) => {
    if (handlerType === "serverFn") return true;
    if (request.method !== "POST") return false;
    // Cookie-authenticated application mutations also use HTTP routes.
    // Better Auth and the signed Midtrans webhook validate their own requests.
    return (
      pathname === "/api/scrape" ||
      pathname.startsWith("/api/scrape/") ||
      pathname.startsWith("/api/admin/") ||
      (pathname.startsWith("/api/payments/") &&
        pathname !== "/api/payments/midtrans/webhook" &&
        pathname !== "/api/payments/midtrans/webhook/")
    );
  },
});

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeadersMiddleware, csrfMiddleware],
}));
