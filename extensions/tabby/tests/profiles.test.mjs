import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { getSections, getTabbyProfiles, recordLaunch } from "../src/utils/get-tabby-profiles.ts";

async function configFile(t, content) {
  const dir = await mkdtemp(join(tmpdir(), "tabby-config-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "config.yaml");
  if (content !== undefined) await writeFile(path, content);
  return path;
}

test("skips invalid entries, resolves groups and keeps stable IDs without copying secrets", async (t) => {
  const path = await configFile(
    t,
    `
groups: [null, { id: g, name: constructor }]
profiles:
  - null
  - { name: [] }
  - { name: " " }
  - { name: Demo, group: g, password: MOCK_SECRET }
  - { id: second, name: Other, type: ssh, group: missing }
`,
  );
  const result = await getTabbyProfiles(path);
  assert.deepEqual(result, await getTabbyProfiles(path));
  assert.equal(result.profiles.length, 2);
  assert.equal(result.profiles[0].type, "local");
  assert.equal(result.profiles[1].type, "ssh");
  assert.ok(!JSON.stringify(result).includes("MOCK_SECRET"));
  assert.deepEqual(
    getSections(result.profiles, [], []).map((s) => s.title),
    ["constructor", "Ungrouped"],
  );
});

test("malformed YAML reports a location without exposing source in errors or logs", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const result = await getTabbyProfiles(await configFile(t, "password: MOCK_SECRET\nbroken: ["));
  assert.match(result.error, /^Invalid YAML at line \d+, column \d+\.$/);
  assert.equal(log.mock.callCount(), 0);
});

test("distinguishes empty, malformed and unreadable configurations", async (t) => {
  assert.deepEqual(await getTabbyProfiles(await configFile(t, "profiles: []")), { profiles: [] });
  for (const input of ["profiles: {}", "profiles: [null]", undefined]) {
    assert.ok((await getTabbyProfiles(await configFile(t, input))).error);
  }
});

test("favorites take priority, recents preserve order and removed profiles disappear", () => {
  const profiles = ["a", "b", "c", "d"].map((id) => ({ id, group: "__proto__" }));
  const sections = getSections(profiles, ["b"], ["missing", "c", "b", "a"]);
  assert.deepEqual(
    sections.map((s) => [s.title, ...s.profiles.map((p) => p.id)]),
    [
      ["Favorites", "b"],
      ["Recently Opened", "c", "a"],
      ["__proto__", "d"],
    ],
  );
  assert.equal(sections[0].profiles[0].group, "__proto__");
});

test("recent launches are unique and limited to five", () => {
  const recent = ["a", "b", "c", "d", "e", "f", "b"].reduce(recordLaunch, []);
  assert.deepEqual(recent, ["b", "f", "e", "d", "c"]);
});
