import assert from "node:assert/strict";
import { createCipheriv, randomBytes, scryptSync } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { gzipSync } from "node:zlib";
import { compareSettings } from "../src/compare.ts";
import { CATALOG } from "../src/catalog.ts";
import { installedAskCommands, loadCatalog } from "../src/installed.ts";
import { allOff, diff, EMPTY_RECORD, isStale, readStates, reconcile, recordApply, restored } from "../src/plan.ts";
import { buildPatch, readSettings, type Settings, writePatch } from "../src/rayconfig.ts";

const TARGET = { id: "c:r:screen-awareness::-::sendWindow", extensionId: "e:r:screen-awareness" };
const OFF = { [TARGET.id]: false };

const dir = mkdtempSync(join(tmpdir(), "hide-pro-"));
after(() => rmSync(dir, { recursive: true }));
const PASSWORD = "test-passphrase";

const settings = (): Settings => ({
  schemaVersion: 1,
  general: { windowMode: "compact", globalHotkey: { key: "Space é \"{[,", modifiers: ["cmd"] }, popToRootTimeout: 90 },
  commands: [
    { id: TARGET.id, extensionId: TARGET.extensionId, enabled: true, alias: "sw", macosHotkey: { key: "k" } },
    { id: "c:r:other::-::x", extensionId: "e:r:other", enabled: true, alias: "o" },
  ],
  internalExtensions: [{ id: "e:r:ai", enabled: false, meta: { secret: "hunter2" } }],
  nodeExtensions: [],
  frecency: [{ itemId: "a", frecencyDate: 1 }],
});

// Same steps as Raycast's exporter: gzip, then AES-256-GCM with a scrypt key, then the tag.
function writeExport(name: string, value: Settings, big = 0) {
  const salt = randomBytes(16);
  const iv = randomBytes(16);
  const header = gzipSync(
    JSON.stringify({ schemaVersion: 3, exportedAt: "2026-12-31T09:00:00.000Z", appVersion: "2.18.1", encryption: { iv: iv.toString("hex"), salt: salt.toString("hex") } }),
  );
  const cipher = createCipheriv("aes-256-gcm", scryptSync(PASSWORD, salt, 32), iv);
  // A nested "settings" key and brackets inside strings must not confuse the reader.
  const payload = {
    ai: { settings: { wrong: true }, text: 'x "settings": {[\\', filler: randomBytes(big).toString("hex") },
    settings: value,
    snippets: { items: ["settings", { settings: 1 }] },
  };
  const body = Buffer.concat([cipher.update(gzipSync(JSON.stringify(payload))), cipher.final()]);
  const prefix = Buffer.alloc(12);
  prefix.write("RAYCFG3\n", "ascii");
  prefix.writeUInt32LE(header.length, 8);
  const path = join(dir, name);
  writeFileSync(path, Buffer.concat([prefix, header, body, cipher.getAuthTag()]));
  return path;
}

test("reads only the settings from an encrypted export, across chunk boundaries", async () => {
  assert.deepEqual((await readSettings(writeExport("a.rayconfig", settings(), 3_000_000), PASSWORD)).settings, settings());
});

test("rejects a wrong passphrase, a damaged file and other files", async () => {
  const path = writeExport("b.rayconfig", settings());
  await assert.rejects(readSettings(path, "wrong"), /Wrong passphrase/);
  const bytes = readFileSync(path);
  bytes[bytes.length - 20] ^= 1;
  writeFileSync(path, bytes);
  await assert.rejects(readSettings(path, PASSWORD), /damaged/);
  writeFileSync(path, "not an export at all");
  await assert.rejects(readSettings(path, PASSWORD), /not a Raycast 2 export/);
});

test("the patch holds one command, keeps its fields and the general settings", async () => {
  const { header, settings: read } = await readSettings(writeExport("c.rayconfig", settings()), PASSWORD);
  const path = join(dir, "patch.rayconfig");
  await writePatch(path, header, buildPatch(read, OFF), "2026-12-31T10:00:00.000Z");
  const patch = await readSettings(path, "");
  assert.equal(patch.header.encryption, undefined);
  assert.equal(statSync(path).mode & 0o777, 0o600);
  assert.deepEqual(patch.settings.general, settings().general);
  assert.deepEqual(patch.settings.commands, [{ ...settings().commands[0], enabled: false }]);
  assert.deepEqual([patch.settings.internalExtensions, patch.settings.nodeExtensions, patch.settings.frecency], [[], [], []]);
});

test("a command without an entry gets a minimal one", () => {
  const value = settings();
  value.commands.shift();
  assert.deepEqual(buildPatch(value, OFF).commands, [{ id: TARGET.id, extensionId: TARGET.extensionId, enabled: false }]);
});

test("compare separates the expected change from others and hides private values", () => {
  const next = settings();
  next.commands[0].enabled = false;
  next.frecency = [];
  assert.deepEqual(compareSettings(settings(), next, OFF).map((c) => [c.path, c.expected]), [[`commands[${TARGET.id}].enabled`, true]]);
  next.general.windowMode = "expanded";
  delete next.commands[0].alias;
  next.internalExtensions[0].meta = { secret: "changed" };
  const others = compareSettings(settings(), next, OFF).filter((c) => !c.expected);
  assert.equal(others.length, 3);
  assert.ok(!JSON.stringify(others).includes("hunter2"));
});

test("compare ignores this extension's own run records but not other extensions", () => {
  const next = settings();
  const entry = (name: string) => ({ id: `c:n:prototype/${name}::-::toggle`, extensionId: `e:n:prototype/${name}`, enabled: true });
  next.commands.push(entry("hide-pro-prototype"));
  next.nodeExtensions.push({ id: "e:n:prototype/hide-pro-prototype", enabled: true });
  assert.deepEqual(compareSettings(settings(), next, OFF), []);
  next.commands.push(entry("another"));
  assert.equal(compareSettings(settings(), next, OFF).length, 3);
});

test("the catalog has unique, well-formed ids that belong to their group", () => {
  const ids = CATALOG.flatMap((group) => group.items.map((item) => item.id));
  assert.equal(new Set(ids).size, ids.length);
  for (const group of CATALOG)
    for (const item of group.items)
      assert.ok(item.id === group.extensionId || item.id.startsWith(`c:r:${group.extensionId.slice(4)}::-::`), item.id);
});

test("an extension change keeps its preferences but leaves dictation words to Raycast", () => {
  const value = settings();
  value.internalExtensions.push({ id: "e:r:dictation", enabled: true, meta: { style: "x", customVocabulary: ["w"] } });
  const patch = buildPatch(value, { "e:r:ai": true, "e:r:dictation": false, "e:r:translator": false });
  assert.deepEqual(patch.internalExtensions, [
    { id: "e:r:ai", enabled: true, meta: { secret: "hunter2" } },
    { id: "e:r:dictation", enabled: false, meta: { style: "x" } },
    { id: "e:r:translator", enabled: false },
  ]);
  assert.deepEqual(patch.commands, []);
  assert.ok("customVocabulary" in value.internalExtensions[1].meta!);
});

test("turn off all, then restore, leaves what the user turned off alone", () => {
  const value = settings(); // AI is already off
  value.commands[0].enabled = false;
  value.commands.push({ id: "c:r:browser::-::aiExtension", extensionId: "e:r:browser", enabled: false });
  const states = readStates(CATALOG, value);
  const off = diff(states, allOff(CATALOG, states));
  assert.ok(Object.values(off).every((on) => !on));
  assert.ok(!("e:r:ai" in off) && !(TARGET.id in off) && !("c:r:browser::-::aiExtension" in off));
  assert.equal(off["e:r:screen-awareness"], false);
  const record = recordApply(EMPTY_RECORD, off, "2026-12-31T10:00:00.000Z");
  const now = { ...states, ...off };
  const kept = reconcile(record, now, "2026-12-31T10:05:00.000Z");
  assert.deepEqual({ ...now, ...diff(now, restored(now, kept.managed)) }, states);
});

test("the record follows the exports and ignores older ones", () => {
  const states = readStates(CATALOG, settings());
  const record = recordApply(EMPTY_RECORD, OFF, "2026-12-31T10:00:00.000Z");
  assert.ok(isStale(record, "2026-12-31T09:00:00.000Z"));
  assert.deepEqual(reconcile(record, states, "2026-12-31T09:00:00.000Z").managed, [TARGET.id]);
  assert.deepEqual(reconcile(record, states, "2026-12-31T10:01:00.000Z").managed, []);
});

test("the turn-off-all file survives a round trip with every field Raycast requires", async () => {
  const { header, settings: read } = await readSettings(writeExport("d.rayconfig", settings()), PASSWORD);
  const states = readStates(CATALOG, read);
  const changes = diff(states, allOff(CATALOG, states));
  const path = join(dir, "all.rayconfig");
  await writePatch(path, header, buildPatch(read, changes), "2026-12-31T10:00:00.000Z");
  const { settings: patch } = await readSettings(path, "");
  assert.deepEqual(patch.general, read.general);
  assert.equal(patch.commands.length + patch.internalExtensions.length, Object.keys(changes).length);
  for (const entry of patch.commands) {
    assert.equal(entry.extensionId, `e:r:${entry.id.slice(4).split("::")[0]}`);
    assert.equal(entry.enabled, false);
  }
  for (const entry of patch.internalExtensions) assert.equal(entry.enabled, false);
});

test("installed extensions with AI tools get an Ask command that turn off all covers", async () => {
  const folder = join(dir, "extensions");
  const add = (name: string, manifest: object | string) => {
    mkdirSync(join(folder, name), { recursive: true });
    writeFileSync(join(folder, name, "package.json"), typeof manifest === "string" ? manifest : JSON.stringify(manifest));
  };
  const uuid = (n: number) => `0000000${n}-0000-0000-0000-000000000000`;
  add(uuid(1), { name: "coffee", title: "Coffee", author: "mooxl", tools: [{}] });
  add(uuid(2), { name: "reminders", title: "Reminders", owner: "raycast", author: "someone", tools: [{}] });
  add(uuid(3), { name: "remote", title: "Remote", author: "a", ai: { mcp: {} } });
  add(uuid(4), { name: "plain", title: "Plain", author: "a", ai: { instructions: "x" } });
  add(uuid(5), "{ broken");
  add("local-dev", { name: "dev", title: "Dev", author: "a", tools: [{}] });
  const ids = (await installedAskCommands(folder)).map((item) => item.id);
  assert.deepEqual(ids, [1, 2, 3].map((n) => `c:n:${uuid(n)}::-::__ai_extension`)); // Coffee, Reminders, Remote
  const catalog = await loadCatalog(folder);
  const states = readStates(catalog, settings());
  const patch = buildPatch(settings(), diff(states, allOff(catalog, states)));
  assert.deepEqual(patch.commands.find((c) => c.id === ids[0]), {
    id: `c:n:${uuid(1)}::-::__ai_extension`, extensionId: `e:n:${uuid(1)}`, enabled: false,
  });
  assert.deepEqual(await loadCatalog(join(dir, "missing")), CATALOG);
});

test("full cycle: with everything off, turn one on, turn all off, then restore just that one", async () => {
  // Stand-in for Raycast: merges a settings file into its saved settings, entry by entry.
  const merge = (saved: Settings, patch: Settings): Settings => {
    const by = (a: Settings["commands"], b: Settings["commands"]) => {
      const all = new Map(a.map((entry) => [entry.id, entry]));
      for (const entry of b) all.set(entry.id, { ...all.get(entry.id), ...entry });
      return [...all.values()];
    };
    return {
      ...saved,
      general: patch.general,
      commands: by(saved.commands, patch.commands),
      internalExtensions: by(saved.internalExtensions, patch.internalExtensions) as Settings["internalExtensions"],
    };
  };
  const folder = join(dir, "cycle");
  const uuid = "00000009-0000-0000-0000-000000000000";
  mkdirSync(join(folder, uuid), { recursive: true });
  writeFileSync(join(folder, uuid, "package.json"), JSON.stringify({ title: "Coffee", tools: [{}] }));
  const catalog = await loadCatalog(folder);
  const coffee = `c:n:${uuid}::-::__ai_extension`;

  let raycast = settings();
  let record = EMPTY_RECORD;
  let minute = 0;
  const at = () => new Date(Date.UTC(2026, 11, 31, 10, minute++)).toISOString();
  const run = async (target: (states: ReturnType<typeof readStates>) => ReturnType<typeof readStates>) => {
    const exportedAt = at();
    const states = readStates(catalog, raycast);
    record = reconcile(record, states, exportedAt);
    const changes = diff(states, target(states));
    const appliedAt = at();
    const path = join(dir, "cycle.rayconfig");
    await writePatch(path, { schemaVersion: 3, exportedAt, appVersion: "2.18.1" }, buildPatch(raycast, changes), appliedAt);
    record = recordApply(record, changes, appliedAt);
    raycast = merge(raycast, (await readSettings(path, "")).settings);
    return changes;
  };

  await run((states) => allOff(catalog, states));
  const allOffState = readStates(catalog, raycast);
  record = EMPTY_RECORD; // Reinstalling the extension clears its record.
  assert.deepEqual(await run((states) => ({ ...states, [coffee]: true })), { [coffee]: true });
  assert.deepEqual(await run((states) => allOff(catalog, states)), { [coffee]: false });
  assert.deepEqual(record.managed, [coffee]);
  assert.deepEqual(readStates(catalog, raycast), allOffState);
  assert.deepEqual(await run((states) => restored(states, record.managed)), { [coffee]: true });
  assert.deepEqual(readStates(catalog, raycast), { ...allOffState, [coffee]: true });
  assert.equal(raycast.commands.find((entry) => entry.id === TARGET.id)?.alias, "sw");
});
