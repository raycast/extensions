/**
 * Live test of the API client layer against a real Uptimely project.
 *
 * Raycast cannot run on the machine this was written on, so this exercises the
 * exact modules the commands and AI tools use (`src/lib/*`), bundled the same
 * way `ray build` bundles them (esbuild), against the production API.
 *
 * Reads the key from UPTIMELY_API_KEY and never prints it. The only writes are
 * on a throwaway monitor this script creates and then deletes.
 */
import { randomUUID } from "node:crypto";

import { checkMonitorStatus, listIncidents } from "../src/lib/ai";
import { buildTargetIndex, classifyStatus, computeUptimePercent, formatUptime, targetKey } from "../src/lib/uptime";
import { UptimelyApiError, UptimelyClient, describeError } from "../src/lib/uptimely-client";

type Check = { name: string; ok: boolean; detail: string };
const checks: Check[] = [];

function record(name: string, ok: boolean, detail: string) {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${detail}`);
}

async function main() {
  const apiKey = process.env.UPTIMELY_API_KEY;
  if (!apiKey) throw new Error("Set UPTIMELY_API_KEY (the value is never printed).");
  const baseUrl = process.env.UPTIMELY_BASE_URL;
  const client = new UptimelyClient({ apiKey, baseUrl, userAgent: "uptimely-raycast-live-test/1.0" });

  // ---- Reads: what Search Monitors, the menu bar and Monitor Detail call ----
  const usageBefore = await client.getUsage();
  record("GET /v1/usage", typeof usageBefore.plan === "string", `plan ${usageBefore.plan}`);

  const monitors = await client.listAllMonitors();
  record(
    "GET /v1/monitors (all pages)",
    Array.isArray(monitors) && monitors.every((m) => m.id && m.name && m.status?.name),
    `${monitors.length} monitors; statuses: ${[...new Set(monitors.map((m) => m.status.name))].join(", ")}`,
  );
  const downCount = monitors.filter((m) => classifyStatus(m.status) === "down").length;
  record("menu-bar down count", Number.isInteger(downCount), `${downCount} down`);

  const config = await client.exportMonitorConfig();
  const targets = buildTargetIndex(config.monitors);
  const withTarget = monitors.filter((m) => targets.has(targetKey(m.name, m.monitor_type))).length;
  record(
    "GET /v1/monitors/export (targets for Copy URL)",
    withTarget > 0,
    `${withTarget}/${monitors.length} monitors have a target`,
  );

  if (monitors.length > 0) {
    const first = monitors[0];
    const single = await client.getMonitor(first.id);
    record("GET /v1/monitors/{id}", single.id === first.id, single.name);
    const history = await client.getStatusHistory(first.id, { days: 30, limit: 200 });
    const uptime = computeUptimePercent(history.data, history.window_days);
    record(
      "GET /v1/monitors/{id}/status-history + uptime",
      history.window_days === 30 && Array.isArray(history.data),
      `${history.data.length} segments, 30-day uptime ${formatUptime(uptime)}`,
    );
  }

  const incidents = await client.listIncidents({ limit: 5 });
  record(
    "GET /v1/incidents",
    Array.isArray(incidents.data),
    `${incidents.data.length} returned, has_more=${incidents.has_more}`,
  );
  const active = await client.listIncidents({ limit: 5, activeOnly: true });
  record(
    "GET /v1/incidents?active_only=true",
    active.data.every((i) => !i.state.is_resolved),
    `${active.data.length} unresolved`,
  );
  if (incidents.data.length > 0) {
    const detail = await client.getIncident(incidents.data[0].id);
    record(
      "GET /v1/incidents/{id}",
      Array.isArray(detail.monitors),
      `#${detail.number} touches ${detail.monitors.length} monitor(s)`,
    );
  }

  // ---- AI tools: the same functions src/tools/*.ts call ----
  const all = await checkMonitorStatus(client, undefined, "test-project");
  record(
    "tool check-monitor-status (no query)",
    all.totalMonitors === monitors.length && all.matched === monitors.length,
    `${all.matched} monitors, ${all.down} down`,
  );
  if (monitors.length > 0) {
    const name = monitors[0].name;
    const one = await checkMonitorStatus(client, name, "test-project");
    record(
      "tool check-monitor-status (by name)",
      one.matched >= 1 &&
        one.monitors[0].name === name &&
        one.monitors[0].dashboardUrl.includes("/dashboard/test-project/monitors/"),
      `"${name}" -> ${one.monitors[0]?.status}, uptime ${one.monitors[0]?.uptimeLast30DaysPercent ?? "n/a"}%`,
    );
  }
  const none = await checkMonitorStatus(client, "no-such-monitor-zz9", undefined);
  record(
    "tool check-monitor-status (no match)",
    none.matched === 0 && Boolean(none.note),
    "returns a note listing the real names",
  );
  const toolIncidents = await listIncidents(client, { limit: 3 }, undefined);
  record(
    "tool list-incidents",
    toolIncidents.incidents.length <= 3 && toolIncidents.incidents.every((i) => i.dashboardUrl.endsWith("/dashboard")),
    `${toolIncidents.incidents.length} incidents, monitors resolved for ${toolIncidents.incidents.filter((i) => i.monitors.length > 0).length}`,
  );

  // ---- Error mapping ----
  const badClient = new UptimelyClient({ apiKey: "uptimely_live_not_a_real_key", baseUrl });
  try {
    await badClient.listMonitorsPage({ limit: 1 });
    record("invalid key -> 401", false, "request unexpectedly succeeded");
  } catch (error) {
    record(
      "invalid key -> 401",
      error instanceof UptimelyApiError && error.status === 401,
      `${(error as UptimelyApiError).code}: ${describeError(error)}`,
    );
  }

  // ---- Reversible writes on a throwaway monitor (Add Monitor + Mute/Unmute) ----
  if (process.env.SKIP_WRITES === "1") {
    console.log("SKIP  writes (SKIP_WRITES=1)");
  } else {
    const name = `Raycast live test ${new Date().toISOString().slice(0, 19)}Z`;
    let createdId: string | undefined;
    try {
      const key = randomUUID();
      const created = await client.createMonitor(
        {
          name,
          monitor_type: "Website",
          url: "https://example.com",
          monitoring_interval: "0 0 * * *",
          failure_threshold: 2,
        },
        key,
      );
      createdId = created.id;
      record("POST /v1/monitors (Add Monitor)", created.name === name, `created ${created.id}`);

      const replay = await client.createMonitor(
        {
          name,
          monitor_type: "Website",
          url: "https://example.com",
          monitoring_interval: "0 0 * * *",
          failure_threshold: 2,
        },
        key,
      );
      record(
        "POST /v1/monitors idempotent replay",
        replay.id === created.id,
        "same Idempotency-Key returns the same monitor",
      );

      const listed = await client.listAllMonitors();
      record(
        "new monitor appears in the list",
        listed.some((m) => m.id === created.id),
        `${listed.length} monitors now`,
      );

      const muted = await client.muteMonitorAlerts(created.id, 30, randomUUID());
      const mutedUntil = muted.alerts_muted_until ? Date.parse(muted.alerts_muted_until) : NaN;
      record(
        "POST /v1/monitors/{id}/mute (Mute Alerts 30 min)",
        muted.monitor_id === created.id && mutedUntil > Date.now() + 25 * 60_000,
        `muted until ${muted.alerts_muted_until}`,
      );
      const unmuted = await client.unmuteMonitorAlerts(created.id);
      record("DELETE /v1/monitors/{id}/mute (Unmute Alerts)", unmuted.alerts_muted_until === null, "mute lifted");
    } finally {
      if (createdId) {
        const deleted = await client.deleteMonitor(createdId);
        record("DELETE /v1/monitors/{id} (cleanup)", deleted.deleted === true, `deleted ${createdId}`);
        try {
          await client.getMonitor(createdId);
          record("cleanup verified", false, "monitor still readable");
        } catch (error) {
          record("cleanup verified", error instanceof UptimelyApiError && error.status === 404, "GET now returns 404");
        }
      }
    }
  }

  const usageAfter = await client.getUsage();
  console.log(`\nAPI requests used by this run: about ${usageAfter.api_requests.used - usageBefore.api_requests.used}`);
  const failed = checks.filter((c) => !c.ok);
  console.log(`${checks.length - failed.length}/${checks.length} checks passed`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`ERROR ${describeError(error)}`);
  process.exitCode = 1;
});
