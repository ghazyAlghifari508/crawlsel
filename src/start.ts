import { createMiddleware, createStart } from "@tanstack/react-start";
import { buildSecurityHeaders } from "~/lib/security-headers";

const securityHeadersMiddleware = createMiddleware().server(async ({ next, pathname, request }) => {
  const result = await next();
  const headers = buildSecurityHeaders(pathname, {
    isProduction: process.env.NODE_ENV === "production",
    requestUrl: request.url,
  });

  for (const [name, value] of headers) {
    result.response.headers.set(name, value);
  }

  return result;
});

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeadersMiddleware],
}));
