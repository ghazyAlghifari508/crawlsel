import { createMiddleware, createStart } from "@tanstack/react-start";
import {
  buildSecurityHeaders,
  resolveDefaultCacheControl,
  scrapeRouteSecurityPolicies,
} from "~/lib/security-headers";

const securityHeadersMiddleware = createMiddleware().server(async ({ next, pathname, request }) => {
  const result = await next();
  const headers = buildSecurityHeaders(pathname, {
    isProduction: process.env.NODE_ENV === "production",
    requestUrl: request.url,
    routePolicies: scrapeRouteSecurityPolicies(pathname),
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

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeadersMiddleware],
}));
