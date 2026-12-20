import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), "");
  const testEnv = Object.fromEntries(
    Object.entries(fileEnv).filter(([key]) => process.env[key] === undefined),
  );

  return {
    resolve: {
      alias: {
        "~": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    test: {
      environment: "node",
      include: ["src/**/*.test.{ts,tsx}"],
      // Integration tests share one PostgreSQL database and the job queue is
      // global, so files must not claim or drain each other's rows.
      fileParallelism: false,
      env: testEnv,
    },
  };
});
