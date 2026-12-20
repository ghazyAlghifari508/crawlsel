import { createFileRoute } from "@tanstack/react-router";
import { publicConfig } from "~/config/public";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: () =>
        Response.json(
          {
            status: "ok",
            service: publicConfig.appName.toLowerCase(),
          },
          {
            headers: {
              "Cache-Control": "no-store",
            },
          },
        ),
    },
  },
});
