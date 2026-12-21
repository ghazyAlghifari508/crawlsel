interface ReadinessReport {
  status: "ok" | "degraded";
  checks: { database: "ok" | "unavailable" };
}

export interface ReadinessResult {
  ready: boolean;
  report: ReadinessReport;
}

/**
 * Process readiness from real dependency probes. The web process is ready only
 * when its required database dependency answers; a failed probe is reported as
 * degraded instead of healthy. Worker availability is a separate process and
 * is not inferred from the web process.
 */
export async function checkReadiness(probe: () => Promise<unknown>): Promise<ReadinessResult> {
  try {
    await probe();
    return { ready: true, report: { status: "ok", checks: { database: "ok" } } };
  } catch {
    return {
      ready: false,
      report: { status: "degraded", checks: { database: "unavailable" } },
    };
  }
}
