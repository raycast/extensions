import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { WebSocketServer } from "ws";
import { watch } from "../src/watch";
import { health, Machine, providerRows, threadRows } from "../src/model";

test("streams T3 updates, host samples and linked machines over authenticated RPC", { timeout: 3500 }, async (t) => {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const devices: string[] = [];
  server.on("connection", (socket, request) => {
    assert.equal(request.headers.authorization, "Bearer test");
    assert.equal(request.url, "/ws?orchestrationProtocol=2");
    socket.on("message", (raw) => {
      const { tag, id } = JSON.parse(raw.toString());
      const chunk = (...values: unknown[]) => socket.send(JSON.stringify({ _tag: "Chunk", requestId: id, values }));
      const exit = (value: unknown) =>
        socket.send(JSON.stringify({ _tag: "Exit", requestId: id, exit: { _tag: "Success", value } }));
      switch (tag) {
        case "orchestration.subscribeShell":
          chunk(
            { kind: "snapshot", snapshot: { threads: [] } },
            {
              kind: "thread.updated",
              location: "active",
              thread: { id: "a", title: "X", status: "running", providerInstanceId: "test" },
            },
          );
          break;
        case "subscribeServerConfig":
          chunk(
            {
              type: "snapshot",
              config: {
                environment: { platform: { machine: "laptop" } },
                settings: { environmentIcon: "cloud" },
                providers: [{ instanceId: "test", enabled: true, driver: "codex" }],
              },
            },
            { type: "settingsPatched", payload: { set: { environmentIcon: "mac-mini" } } },
            { type: "settingsUpdated", payload: { settings: { environmentIcon: null } } },
          );
          break;
        case "server.getHostResources":
          exit({ cpuUtilization: 0.5, availableMemoryBytes: 2, totalMemoryBytes: 8 });
          break;
        case "peerLinks.list":
          exit({ links: [{ environmentId: "remote", label: "Server", status: "unreachable" }] });
          break;
      }
    });
  });
  const m: Machine = { id: "mac", name: "Mac", online: false };
  const session = { token: "test", expires: Date.now() + 60000, origin: "http://127.0.0.1:" + address.port };
  let stop: () => void;
  t.after(() => {
    stop();
    server.close();
  });
  await new Promise<void>((resolve, reject) => {
    let peer = false;
    const done = () => {
      if (peer && m.threads?.length && m.providers && m.resources) resolve();
    };
    stop = watch(
      session,
      "overview",
      (patch) => {
        if (patch.device) devices.push(patch.device);
        Object.assign(m, patch);
        done();
      },
      () => reject(new Error("unexpected disconnect")),
      (links) => {
        peer = links[0]?.status === "unreachable";
        done();
      },
    );
  });
  assert.equal(health(m).ram, "75%");
  assert.equal(providerRows([m])[0].active, true);
  assert.equal(threadRows([m])[0].name, "X");
  assert.deepEqual(devices, ["cloud", "mac-mini", "laptop"]);
  assert.equal(threadRows([m])[0].device, "laptop");
});
