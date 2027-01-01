import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { test } from "node:test";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createClient } from "../src/bridge.ts";

const execute = promisify(execFile);
const assets = new URL("../dist/assets/", import.meta.url);
const binary = fileURLToPath(new URL("compiled_raycast_swift/swift", assets));

test("Raycast exposes one Rerack command that opens the layout list", async () => {
  const manifest = JSON.parse(await readFile(new URL("../dist/package.json", import.meta.url), "utf8"));
  assert.deepEqual(
    manifest.commands.map(({ name, title, mode }) => ({ name, title, mode })),
    [{ name: "layouts", title: "Rerack", mode: "view" }],
  );
});

test("the extension ships only the icon and the helper compiled by Raycast", async () => {
  assert.deepEqual((await readdir(assets)).sort(), ["compiled_raycast_swift", "rerack.png"]);
  assert.deepEqual(await readdir(new URL("compiled_raycast_swift/", assets)), ["swift"]);
});

test("the Raycast client drives the packaged Swift helper", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "rerack extension "));
  t.after(() => rm(root, { recursive: true, force: true }));
  const env = { ...process.env, RERACK_HOME: root, RERACK_DEMO: "1", LLVM_PROFILE_FILE: "/dev/null" };
  // Match Raycast's Swift transport while keeping the test independent of Raycast's UI.
  async function invoke(args) {
    const { stdout } = await execute(binary, ["runRerack", JSON.stringify(args)], { env });
    return JSON.parse(stdout);
  }
  const client = createClient(invoke);

  // Verify simulation before asking for app metadata or triggering a move.
  assert.deepEqual(await client.listLayouts(), [
    { name: "code", windows: 2, apps: 0, displays: 2, unavailable: false },
    { name: "review", windows: 3, apps: 0, displays: 2, unavailable: false },
  ]);
  assert.ok((await client.listApps()).every((app) => app.allowed && app.bundle.startsWith("demo.")));
  await client.allowApp("demo.Terminal");
  await client.saveLayout("Daily desk");
  await assert.rejects(client.saveLayout("Daily desk"), /already exists/);
  await assert.rejects(client.saveLayout("--force"));
  await assert.rejects(client.restoreLayout("--help"));
  await assert.rejects(client.saveLayout("../outside"));
  const daily = async () => (await client.listLayouts()).find((item) => item.name === "Daily desk");
  const defaults = await daily();
  await client.saveLayout("Daily desk", { overwrite: true });
  assert.deepEqual(await daily(), defaults);
  assert.equal((await client.previewLayout("review")).moves.length, 3);
  assert.equal((await client.previewLayout("Daily desk")).unchanged, 5);
  await client.restoreLayout("review");
  assert.equal((await client.previewLayout("review")).unchanged, 3);
  await client.undoLayout();
  assert.equal((await client.previewLayout("Daily desk")).unchanged, 5);

  // Preview leaves Chrome closed. Restore reopens its window at the saved position.
  const saved = join(root, "Demo", "layouts", "Daily desk.json");
  const layout = JSON.parse(await readFile(saved, "utf8"));
  const savedChrome = layout.layout.windows.find((slot) => slot.bundle === "demo.Chrome");
  assert.ok(savedChrome);
  // Only geometry and app metadata should cross the bridge, even for an older file.
  const extra = structuredClone(layout);
  extra.layout.tabs = "ignored";
  extra.layout.windows.find((slot) => slot.bundle === "demo.Chrome").tabs = ["ignored"];
  await writeFile(saved, JSON.stringify(extra));
  const shown = JSON.parse(await invoke(["show", "--json", "--", "Daily desk"]));
  assert.equal(shown.code, 0);
  assert.deepEqual(JSON.parse(shown.output), layout.layout);
  assert.doesNotMatch(JSON.stringify(await client.previewLayout("Daily desk")), /ignored/);
  const active = join(root, "Demo", "desktop", "active.json");
  const desktop = JSON.parse(await readFile(active, "utf8"));
  desktop.layout.windows = desktop.layout.windows.filter((slot) => slot.bundle !== "demo.Chrome");
  await writeFile(active, JSON.stringify(desktop));
  const preview = await client.previewLayout("Daily desk");
  assert.deepEqual(Object.keys(preview).sort(), ["displays", "moves", "name", "reopen", "skipped", "unchanged"]);
  assert.deepEqual(preview.reopen, ["demo.Chrome"]);
  assert.deepEqual(preview.skipped, []);
  assert.equal(preview.unchanged, 4);
  assert.deepEqual(JSON.parse(await readFile(active, "utf8")), desktop);
  await client.restoreLayout("Daily desk");
  const restored = await client.previewLayout("Daily desk");
  assert.deepEqual(restored.reopen, []);
  assert.equal(restored.unchanged, 5);
  const reopened = JSON.parse(await readFile(active, "utf8"));
  assert.deepEqual(
    reopened.layout.windows.filter((slot) => slot.bundle === "demo.Chrome"),
    [savedChrome],
  );

  // The user should see which app is unavailable on a partial restore.
  layout.layout.windows[0].bundle = "demo.Unavailable";
  await writeFile(saved, JSON.stringify(layout));
  assert.deepEqual((await client.previewLayout("Daily desk")).skipped, ["demo.Unavailable"]);
  await assert.rejects(client.restoreLayout("Daily desk"), /demo\.Unavailable/);

  await writeFile(saved, "{");
  assert.equal((await daily()).unavailable, true);
  assert.equal((await client.listLayouts()).filter((item) => !item.unavailable).length, 2);
  await assert.rejects(client.restoreLayout("Daily desk"));

  await client.deleteLayout("Daily desk");
  assert.equal((await client.listLayouts()).length, 2);
});
