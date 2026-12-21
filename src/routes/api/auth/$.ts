import { createFileRoute } from "@tanstack/react-router";
import { getAuth } from "~/lib/auth.server";

async function handleAuthRequest(request: Request): Promise<Response> {
  const response = await getAuth().handler(request);
  if (response.headers.has("Cache-Control")) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "private, no-store");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => handleAuthRequest(request),
      POST: ({ request }) => handleAuthRequest(request),
    },
  },
});
