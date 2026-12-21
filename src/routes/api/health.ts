import { createFileRoute } from "@tanstack/react-router";
import { sql } from "drizzle-orm";
import { publicConfig } from "~/config/public";
import { getDb } from "~/db/index.server";
import { checkReadiness } from "~/lib/health";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const { ready, report } = await checkReadiness(() => getDb().execute(sql`select 1`));
        return Response.json(
          { ...report, service: publicConfig.appName.toLowerCase() },
          {
            status: ready ? 200 : 503,
            headers: {
              "Cache-Control": "no-store",
            },
          },
        );
      },
    },
  },
});
