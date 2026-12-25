import assert from "node:assert/strict";
import { test } from "node:test";
import {
  baseUrl,
  dashboardUrl,
  deploymentRow,
  environmentStatuses,
  inTurns,
  isInProgress,
  lastDeployment,
  recentDeployments,
  serviceRow,
  serviceWord,
  siteUrl,
} from "../src/lib/model.ts";

const deployment = (id: string, status: string, createdAt: string, source = {}) => ({
  id,
  serviceId: "s",
  environmentId: "e",
  status,
  statusDetail: "",
  createdAt,
  image: "",
  source,
});
const environment = { id: "e", name: "production", failing: 0, lastFailed: 0, deploying: 0 };
const project = { id: "p", name: "shop", environments: [environment] };

test("an address works as people type it", () => {
  assert.equal(baseUrl(" servera.example.com "), "https://servera.example.com");
  assert.equal(baseUrl("https://servera.example.com/projects/1?env=2"), "https://servera.example.com");
  assert.equal(baseUrl("http://localhost:8080/"), "http://localhost:8080");
  assert.equal(baseUrl("localhost:8080"), "http://localhost:8080");
  assert.throws(() => baseUrl("not an address"));
});

test("a service says what a newer deployment does, and else how it is", () => {
  assert.equal(serviceWord({ is: "online", doing: "building" }).label, "Building");
  assert.equal(serviceWord({ is: "down" }).tone, "danger");
  assert.deepEqual(serviceWord({ is: "hibernating" }), { label: "hibernating", tone: "neutral" });
  assert.equal(lastDeployment({ is: "online", lastFailed: true, lastHeld: true })?.tone, "warning");
  assert.equal(lastDeployment({ is: "online", lastFailed: true, doing: "queued" }), undefined);
  assert.ok(isInProgress("waiting") && !isInProgress("active") && !isInProgress("crashed"));
});

test("a deployment is named after its commit, or else its image", () => {
  const title = (source: object, image = "") =>
    deploymentRow({ ...deployment("d", "active", "", source), image }).title;
  assert.equal(title({ message: "Fix it\n\nBecause", commit: "abcdef123" }), "Fix it");
  assert.equal(title({ commit: "abcdef123" }), "Commit abcdef1");
  assert.equal(title({ image: "nginx:1" }), "nginx:1");
  assert.equal(title({}, "servera/x"), "servera/x");
  assert.equal(title({}), "Deployment");
});

test("deployments are there once each, newest first, across services", () => {
  const live = deployment("live", "active", "2026-01-01T00:00:00Z");
  const next = deployment("next", "building", "2026-01-03T00:00:00Z");
  const item = (name: string, more: object) => ({
    service: { id: name, name, kind: "app", template: "" },
    state: { is: "online" },
    changes: 0,
    deployment: live,
    domains: [
      { hostname: "a.example.com", status: "active" },
      { hostname: "b.example.com", status: "pending" },
    ],
    ...more,
  });
  const a = serviceRow(project, environment, item("a", { next, failed: live }));
  assert.deepEqual(
    a.deployments.map((d) => d.id),
    ["next", "live"],
  );
  assert.deepEqual(a.hostnames, ["a.example.com"]);
  const b = serviceRow(
    project,
    environment,
    item("b", { deployment: deployment("mid", "failed", "2026-01-02T00:00:00Z"), domains: null }),
  );
  assert.deepEqual(
    recentDeployments([a, b]).map((r) => r.deployment.id),
    ["next", "mid", "live"],
  );
  assert.deepEqual(serviceRow(project, environment, item("c", { deployment: null })).deployments, []);
});

test("links lead to the dashboard and to the service's own address", () => {
  const url = dashboardUrl("https://x.dev", { projectId: "p", environmentId: "e", serviceId: "s", deployment: "d" });
  assert.equal(url, "https://x.dev/projects/p?env=e&service=s&deployment=d");
  assert.equal(siteUrl("http://localhost:8080", "a.example.com"), "https://a.example.com");
  assert.equal(siteUrl("http://localhost:8080", "a.servera.localhost"), "http://a.servera.localhost");
});

test("the menu bar lists what is down first, and leaves out previews and what is fine", () => {
  const env = (name: string, more: object) => ({ ...environment, id: name, name, ...more });
  const found = environmentStatuses([
    {
      id: "1",
      name: "one",
      environments: [env("fine", {}), env("busy", { deploying: 2 }), env("pr", { failing: 3, preview: true })],
    },
    { id: "2", name: "two", environments: [env("bad", { failing: 1 })] },
    { id: "3", name: "three", environments: null },
  ]);
  assert.deepEqual(
    found.map((e) => e.environmentName),
    ["bad", "busy"],
  );
});

test("many requests go a few at a time and keep their order", async () => {
  let running = 0;
  let most = 0;
  const got = await inTurns([5, 1, 4, 2, 3], 2, async (n) => {
    most = Math.max(most, ++running);
    await new Promise((done) => setTimeout(done, n));
    running--;
    return n * 10;
  });
  assert.deepEqual(got, [50, 10, 40, 20, 30]);
  assert.equal(most, 2);
});
