// Exercises every API call of the extension against a real SolidPing server.
//
//   SOLIDPING_URL=http://localhost:4000 SOLIDPING_TOKEN=pat_... npm run test:api
//
// Read-only by default. SOLIDPING_WRITE=1 also creates one check per supported
// type and acknowledges, un-acknowledges and resolves the newest active
// incident: use it against a test server only.

import { SolidPingClient } from "../src/lib/client";
import { buildCreateCheckInput, CHECK_TYPES, checkTarget, displayStatus, isFailing } from "../src/lib/format";

const SAMPLE_TARGETS: Record<string, string> = {
  http: "https://example.com",
  tcp: "example.com:443",
  icmp: "example.com",
  dns: "example.com",
  ssl: "example.com",
  domain: "example.com",
};

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

async function main() {
  const token = process.env.SOLIDPING_TOKEN;
  assert(token, "SOLIDPING_TOKEN is required");
  const client = new SolidPingClient({
    serverUrl: process.env.SOLIDPING_URL ?? "https://solidping.io",
    token,
    organization: process.env.SOLIDPING_ORG,
  });

  const me = await client.me();
  const org = await client.organization();
  console.log(`me: ${me.user.email}, organization: ${org}`);
  console.log(`dashboard: ${await client.dashboardUrl()}`);

  const checks = await client.listChecks();
  console.log(`checks: ${checks.length} (${checks.filter(isFailing).length} failing)`);
  for (const c of checks.slice(0, 5)) {
    console.log(`  ${displayStatus(c).padEnd(10)} ${c.type.padEnd(6)} ${c.name} - ${checkTarget(c)}`);
  }

  if (checks.length) {
    const first = checks[0];
    const fetched = await client.getCheck(first.uid);
    assert(fetched.uid === first.uid, "getCheck returns the same check");
    const results = await client.listResults(first.uid, 5);
    console.log(
      `results of ${first.slug}: ${results.map((r) => `${r.status}/${Math.round(r.durationMs ?? 0)}ms`).join(", ")}`,
    );
    console.log(`check url: ${await client.checkUrl(first)}`);
  }

  const active = await client.listIncidents("active");
  const resolved = await client.listIncidents("resolved", 5);
  console.log(`incidents: ${active.length} active, ${resolved.length} recently resolved`);

  if (process.env.SOLIDPING_WRITE === "1") {
    for (const type of CHECK_TYPES) {
      const suffix = Math.random().toString(36).slice(2, 8);
      const target = SAMPLE_TARGETS[type.value].replace("example.com", `example-${suffix}.com`);
      const created = await client.createCheck(
        buildCreateCheckInput({ type: type.value, target, period: type.defaultPeriod, name: `Raycast ${type.title}` }),
      );
      assert(created.type === type.value, `created a ${type.value} check`);
      console.log(`created ${created.type} check ${created.slug}: ${await client.checkUrl(created)}`);
    }

    const incident = active[0];
    if (incident) {
      const acked = await client.acknowledgeIncident(incident.uid);
      assert(acked.acknowledgedAt, "incident acknowledged");
      const unacked = await client.unacknowledgeIncident(incident.uid);
      assert(!unacked.acknowledgedAt, "acknowledgement removed");
      const done = await client.resolveIncident(incident.uid);
      assert(done.state === "resolved", "incident resolved");
      console.log(`incident ${incident.uid}: acknowledged, un-acknowledged, resolved`);
    }
  }

  console.log("OK");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
