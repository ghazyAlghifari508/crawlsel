export interface SecurityPolicy {
  contentSecurityPolicy: string;
  frameAncestors: "none" | "self";
  xFrameOptions: "DENY" | "SAMEORIGIN";
  referrerPolicy: string;
}

interface RouteSecurityPolicy {
  pathPrefix: string;
  contentSecurityPolicy: string;
  frameAncestors?: SecurityPolicy["frameAncestors"];
  xFrameOptions?: SecurityPolicy["xFrameOptions"];
  referrerPolicy?: string;
}

export interface SecurityHeaderOptions {
  isProduction: boolean;
  requestUrl?: string;
  routePolicies?: readonly RouteSecurityPolicy[];
}

function buildContentSecurityPolicy(isProduction: boolean): string {
  const directives = [
    "default-src 'self'",
    isProduction
      ? "script-src 'self' 'unsafe-inline'"
      : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    isProduction ? "connect-src 'self'" : "connect-src 'self' ws: wss:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    isProduction ? "upgrade-insecure-requests" : "",
  ];

  return directives.filter(Boolean).join("; ");
}

export function resolveSecurityPolicy(
  pathname: string,
  options: Pick<SecurityHeaderOptions, "isProduction" | "routePolicies">,
): SecurityPolicy {
  const base: SecurityPolicy = {
    contentSecurityPolicy: buildContentSecurityPolicy(options.isProduction),
    frameAncestors: "none",
    xFrameOptions: "DENY",
    referrerPolicy: "strict-origin-when-cross-origin",
  };

  const routePolicy = options.routePolicies?.find(
    (policy) => pathname === policy.pathPrefix || pathname.startsWith(`${policy.pathPrefix}/`),
  );

  if (!routePolicy) {
    return base;
  }

  return {
    contentSecurityPolicy: routePolicy.contentSecurityPolicy,
    frameAncestors: routePolicy.frameAncestors ?? base.frameAncestors,
    xFrameOptions: routePolicy.xFrameOptions ?? base.xFrameOptions,
    referrerPolicy: routePolicy.referrerPolicy ?? base.referrerPolicy,
  };
}

export function buildSecurityHeaders(pathname: string, options: SecurityHeaderOptions): Headers {
  const policy = resolveSecurityPolicy(pathname, options);
  const headers = new Headers();

  headers.set(
    "Content-Security-Policy",
    `${policy.contentSecurityPolicy}; frame-ancestors '${policy.frameAncestors}'`,
  );
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", policy.xFrameOptions);
  headers.set("Referrer-Policy", policy.referrerPolicy);
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");

  if (options.isProduction && options.requestUrl) {
    try {
      const url = new URL(options.requestUrl);
      if (url.protocol === "https:") {
        headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
      }
    } catch {
      // Malformed request URLs are handled by the router; headers stay at safe defaults.
    }
  }

  return headers;
}
