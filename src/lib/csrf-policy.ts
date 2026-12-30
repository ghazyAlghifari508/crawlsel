const MIDTRANS_WEBHOOK_PATHS = new Set([
  "/api/payments/midtrans/webhook",
  "/api/payments/midtrans/webhook/",
]);

/**
 * Decides which requests must pass the CSRF check: every server function, and
 * the cookie-authenticated HTTP mutations. Better Auth and the signed Midtrans
 * webhook verify their own requests.
 */
export function requiresCsrfValidation(request: {
  handlerType: string;
  method: string;
  pathname: string;
}): boolean {
  if (request.handlerType === "serverFn") return true;
  if (request.method !== "POST") return false;
  // The router matches paths case-insensitively, so this policy must as well.
  const path = request.pathname.toLowerCase();
  return (
    path === "/api/scrape" ||
    path.startsWith("/api/scrape/") ||
    path.startsWith("/api/admin/") ||
    (path.startsWith("/api/payments/") && !MIDTRANS_WEBHOOK_PATHS.has(path))
  );
}
