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

export const SCRAPE_PREVIEW_META_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; connect-src 'none'; frame-src 'none'; child-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

export const SCRAPE_PREVIEW_HEADER_CSP = `sandbox; ${SCRAPE_PREVIEW_META_CSP}`;

export const TEMPLATE_PREVIEW_HOST_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; frame-src 'self' about:; base-uri 'none'; form-action 'none'";

export const SCRAPE_ARTIFACT_HEADER_CSP = "sandbox; default-src 'none'";

const SCRAPE_PREVIEW_PATH = /^\/api\/scrape\/[^/]+\/preview$/;
const SCRAPE_ARTIFACT_PATH = /^\/api\/scrape\/[^/]+\/artifact\/[^/]+$/;
// Case-insensitive because the router also matches paths in any casing.
const TEMPLATE_DOWNLOAD_PATH = /^\/api\/templates\/[^/]+\/artifacts\/[^/]+\/?$/i;

/** A stored file that must never render or be framed. */
function downloadPolicy(pathname: string): RouteSecurityPolicy {
  return {
    pathPrefix: pathname,
    contentSecurityPolicy: SCRAPE_ARTIFACT_HEADER_CSP,
    frameAncestors: "none",
    xFrameOptions: "DENY",
    referrerPolicy: "no-referrer",
  };
}

/**
 * Route-scoped policies for stored scrape artifacts. The preview document is
 * framed only by the application origin and runs under a sandboxed CSP; all
 * other artifact exports are strictly non-renderable downloads.
 */
export function scrapeRouteSecurityPolicies(pathname: string): RouteSecurityPolicy[] {
  if (SCRAPE_PREVIEW_PATH.test(pathname)) {
    return [
      {
        pathPrefix: pathname,
        contentSecurityPolicy: SCRAPE_PREVIEW_HEADER_CSP,
        frameAncestors: "self",
        xFrameOptions: "SAMEORIGIN",
        referrerPolicy: "no-referrer",
      },
    ];
  }
  if (SCRAPE_ARTIFACT_PATH.test(pathname)) {
    return [downloadPolicy(pathname)];
  }
  return [];
}

export function templateRouteSecurityPolicies(pathname: string): RouteSecurityPolicy[] {
  if (/^\/api\/templates\/[^/]+\/preview\/?$/i.test(pathname)) {
    return [
      {
        pathPrefix: pathname,
        contentSecurityPolicy: TEMPLATE_PREVIEW_HOST_CSP,
        referrerPolicy: "no-referrer",
      },
    ];
  }
  return TEMPLATE_DOWNLOAD_PATH.test(pathname) ? [downloadPolicy(pathname)] : [];
}

export function paymentRouteSecurityPolicies(
  pathname: string,
  options: {
    isProduction: boolean;
    snapOrigin?: string;
    coreApiOrigin?: string;
  },
): RouteSecurityPolicy[] {
  if (!options.snapOrigin) {
    return [];
  }
  const normalized =
    pathname.endsWith("/") && pathname.length > 1 ? pathname.slice(0, -1) : pathname;
  if (normalized !== "/pricing" && normalized !== "/billing") {
    return [];
  }
  const origins = [options.snapOrigin, options.coreApiOrigin].filter(Boolean).join(" ");
  const directives = [
    "default-src 'self'",
    options.isProduction
      ? `script-src 'self' 'unsafe-inline' ${options.snapOrigin}`
      : `script-src 'self' 'unsafe-inline' 'unsafe-eval' ${options.snapOrigin}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https://lh3.googleusercontent.com ${options.snapOrigin}`,
    "font-src 'self' data:",
    options.isProduction
      ? `connect-src 'self' ${origins}`
      : `connect-src 'self' ws: wss: ${origins}`,
    `frame-src 'self' ${options.snapOrigin}`,
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self' ${options.snapOrigin}`,
    options.isProduction ? "upgrade-insecure-requests" : "",
  ];
  return [
    {
      pathPrefix: normalized,
      contentSecurityPolicy: directives.filter(Boolean).join("; "),
      frameAncestors: "none",
      xFrameOptions: "DENY",
      referrerPolicy: "strict-origin-when-cross-origin",
    },
  ];
}

function buildContentSecurityPolicy(isProduction: boolean): string {
  const directives = [
    "default-src 'self'",
    isProduction
      ? "script-src 'self' 'unsafe-inline'"
      : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://lh3.googleusercontent.com",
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

export function resolveDefaultCacheControl(pathname: string): string | null {
  if (pathname.startsWith("/assets/")) {
    return null;
  }
  return "private, no-store";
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
