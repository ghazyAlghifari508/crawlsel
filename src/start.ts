import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { getServerEnv } from "~/config/env.server";
import { resolveMidtransConfig } from "~/features/payments/config";
import { requiresCsrfValidation } from "~/lib/csrf-policy";
import {
  buildSecurityHeaders,
  paymentRouteSecurityPolicies,
  resolveDefaultCacheControl,
  scrapeRouteSecurityPolicies,
  templateRouteSecurityPolicies,
} from "~/lib/security-headers";

const securityHeadersMiddleware = createMiddleware().server(async ({ next, pathname, request }) => {
  const result = await next();
  const isProduction = process.env.NODE_ENV === "production";
  const midtrans = resolveMidtransConfig(getServerEnv());
  const routePolicies = [
    ...scrapeRouteSecurityPolicies(pathname),
    ...templateRouteSecurityPolicies(pathname),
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
  filter: ({ handlerType, pathname, request }) =>
    requiresCsrfValidation({ handlerType, pathname, method: request.method }),
});

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeadersMiddleware, csrfMiddleware],
}));
