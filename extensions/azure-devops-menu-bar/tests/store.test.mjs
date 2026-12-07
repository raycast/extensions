import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { storeProblems } from "../scripts/check-store.mjs";

const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const metadata = JSON.parse(await readFile(new URL("../store.json", import.meta.url), "utf8"));

function pngHeader(width, height) {
  const bytes = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(bytes);
  bytes.write("IHDR", 12);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

test("the Store check reports each missing artifact and unresolved author/owner", async () => {
  const problems = await storeProblems(
    { ...manifest, author: "REPLACE_WITH_RAYCAST_USERNAME" },
    { ...metadata, githubOwner: "REPLACE_WITH_GITHUB_OWNER" },
    async (path) => (path.startsWith("assets/") ? pngHeader(512, 512) : Buffer.alloc(0)),
  );
  assert.equal(problems.length, 5);
  assert.match(problems[0], /package.json.*author/u);
  assert.match(problems[1], /store.json.*githubOwner/u);
  assert.ok(problems.slice(2).every((p) => p.includes("Capture Window")));
});

test("Store visual metadata requires the advertised PNG dimensions", async () => {
  const ready = { ...manifest, author: "test-account" };
  const meta = { ...metadata, githubOwner: "test-owner" };
  const read = async (path) => (path.startsWith("assets/") ? pngHeader(512, 512) : pngHeader(2000, 1250));
  assert.deepEqual(await storeProblems(ready, meta, read), []);
  const problems = await storeProblems(ready, meta, async () => pngHeader(800, 600));
  assert.equal(problems.length, 4);
});

test("manifest exposes the scheduled macOS menu and browse views without a separate refresh command", () => {
  assert.deepEqual(manifest.platforms, ["macOS"]);
  assert.deepEqual(
    manifest.commands.map((command) => command.name),
    ["menu-bar", "pull-requests", "pipelines"],
  );
  assert.equal(manifest.commands[0].interval, "1m");
  const refresh = manifest.preferences.find((pref) => pref.name === "refreshMinutes");
  assert.equal(refresh.default, "10");
  assert.deepEqual(
    refresh.data.map(({ value }) => value),
    ["1", "5", "10", "20", "30", "60"],
  );
  assert.equal(manifest.preferences.find((pref) => pref.name === "pat").type, "password");
});
