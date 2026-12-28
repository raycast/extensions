import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { languages } from "../src/runner.ts";

const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

test("preserve the original command and expose an entry point per language", async () => {
  assert.equal(manifest.name, "node-js-evaluate");
  assert.deepEqual(
    manifest.commands.map(({ name }) => name).sort(),
    ["index", "snippet", ...Object.keys(languages)].sort(),
  );
  for (const { name, icon } of manifest.commands) {
    await readFile(new URL(`../src/${name}.tsx`, import.meta.url));
    const png = await readFile(new URL(`../assets/${icon ?? manifest.icon}`, import.meta.url));
    assert.equal(png.readUInt32BE(16), 512);
    assert.equal(png.readUInt32BE(20), 512);
  }
});

test("live evaluation needs a separate explicit opt-in for every runtime", () => {
  const prefs = manifest.preferences.filter(({ name }) => name === "fastEvaluation" || name.startsWith("live"));
  assert.deepEqual(prefs.map(({ name }) => name).sort(), ["fastEvaluation", "liveGo", "livePython", "liveTypeScript"]);
  for (const pref of prefs) {
    assert.equal(pref.type, "checkbox");
    assert.equal(pref.default, false);
    assert.equal(pref.required, false);
  }
});
