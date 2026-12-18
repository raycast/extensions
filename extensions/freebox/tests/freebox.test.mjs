import test from "node:test";
import assert from "node:assert/strict";
import { createClient, serverOrigin } from "../src/api.ts";
import { devices, restart } from "../src/network.ts";
import { chart, speed, uptime, temperatures, stateLabel } from "../src/metrics.ts";

const noop = async () => {};
test("Only active hosts and valid current IPs appear, IPv4 first", () => {
  assert.deepEqual(
    devices([
      {
        id: "a",
        active: true,
        primary_name: " TV ",
        l3connectivities: [
          { addr: "fd00::1" },
          { addr: "192.168.1.1" },
          { addr: "192.168.1.1" },
          { addr: "192.168.1.2", active: false },
          { addr: "bad" },
        ],
      },
      { id: "x", active: false },
      { id: "z", active: true },
    ]),
    [
      { id: "a", name: "TV", ips: ["192.168.1.1", "fd00::1"] },
      { id: "z", name: "z", ips: [] },
    ],
  );
});
test("Status, sensor fallback, units and missing samples", () => {
  assert.equal(speed(125000), "1.0");
  assert.equal(speed(undefined), "—");
  assert.equal(uptime({ uptime_val: 90060 }), "1d 1h 1m");
  assert.equal(stateLabel("going_up"), "Connecting");
  assert.deepEqual(temperatures({ temp_sw: 42 }), [{ name: "Switch", value: 42 }]);
  assert.equal(chart([], 86400, "rate_up"), "No samples");
  assert.match(
    chart(
      [
        { time: 0, rate_up: 125000 },
        { time: 86400, rate_up: 0 },
      ],
      86400,
      "rate_up",
    ),
    /█·{22}_.*\nPeak 1.0/,
  );
});
test("Cancellation sends no request", async () => {
  assert.equal(await restart(async () => false, assert.fail, assert.fail, assert.fail), "cancelled");
});
test("Restart once and wait for an outage before announcing recovery", async () => {
  let count = 0;
  const states = ["up", "down", "going_up", "up"];
  assert.equal(
    await restart(
      async () => true,
      async () => count++,
      async () => states.shift(),
      noop,
      4,
    ),
    "online",
  );
  assert.equal(count, 1);
  assert.equal(states.length, 0);
  assert.equal(
    await restart(
      async () => true,
      noop,
      async () => "up",
      noop,
      2,
    ),
    "unconfirmed",
  );
});
test("Local addresses, HTTPS and unsafe origins", () => {
  assert.equal(serverOrigin("192.168.1.254"), "http://192.168.1.254");
  assert.equal(serverOrigin("https://server.example:1234/"), "https://server.example:1234");
  for (const host of ["http://example.org", "https://user@server.example", "mafreebox.freebox.fr/foo"])
    assert.throws(() => serverOrigin(host));
});

function fixture(handle) {
  let sessions = 0;
  const client = createClient(
    "http://mafreebox.freebox.fr",
    async () => "test-token",
    async (url, options) => {
      const path = new URL(url).pathname;
      const ok = (result) => Response.json({ success: true, result });
      assert.equal(options.redirect, "error");
      if (path === "/api_version") return Response.json({ api_version: "14.1", api_base_url: "/api/" });
      if (path === "/api/v14/login/") return ok({ challenge: "nonce" });
      if (path === "/api/v14/login/session/") {
        assert.match(JSON.parse(options.body).password, /^[a-f0-9]{40}$/);
        return ok({ session_token: "session" + ++sessions });
      }
      return handle(path, options, ok);
    },
  );
  return client;
}
const expired = () => Response.json({ success: false, error_code: "auth_required" }, { status: 403 });
test("Pairing works before login", async () => {
  const client = fixture((path, options, ok) => {
    assert.equal(options.headers["X-Fbx-App-Auth"], undefined);
    if (path === "/api/v14/login/authorize/" && options.method === "POST")
      return ok({ track_id: 4, app_token: "test" });
    assert.equal(path, "/api/v14/login/authorize/4");
    return ok({ status: "granted" });
  });
  assert.equal((await client.status((await client.pair("Mac")).track_id)).status, "granted");
});
test("Concurrent reads share login and refresh once after expiry", async () => {
  const client = fixture((path, options, ok) => {
    const token = options.headers["X-Fbx-App-Auth"];
    return token === "session1" ? expired() : ok(token);
  });
  assert.deepEqual(await Promise.all([client.request("/connection/"), client.request("/system/")]), [
    "session2",
    "session2",
  ]);
});
test("A rejected reboot is never replayed", async () => {
  let calls = 0;
  const client = fixture(() => {
    calls++;
    return expired();
  });
  await assert.rejects(client.request("/system/reboot/", "POST"), /Authorize/);
  assert.equal(calls, 1);
});
test("Upload preserves multipart boundary handling and permission errors are actionable", async () => {
  const client = fixture((path, options) => {
    assert.equal(options.headers["Content-Type"], undefined);
    assert.ok(options.body instanceof FormData);
    return Response.json({ success: false, error_code: "insufficient_rights" });
  });
  await assert.rejects(client.request("/downloads/add", "POST", new FormData()), /permissions/);
});
