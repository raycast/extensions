import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  deleteCategory,
  deleteHook,
  deletePreset,
  duplicateCategory,
  loadCatalog,
  saveCategory,
  saveHook,
  savePreset,
  setHookEnabled,
} from "../src/lib/catalog.ts";

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "deep-work-focus-catalog-"));
}

test("catalog seeds once, enforces read-only built-ins, unique names, and cleans preset references on delete", async () => {
  const dir = makeTempDir();
  try {
    const initial = await loadCatalog(dir);
    assert.equal(initial.v, 1);
    assert.equal(initial.rev, 1);
    assert.equal(initial.categories.length, 6);
    assert.equal(initial.presets.length, 2);

    // Built-in category cannot be edited or deleted
    await assert.rejects(
      () => saveCategory(dir, { id: "social", name: "Social Edited", apps: [], sites: ["x.com"] }),
      /read-only/i,
    );
    await assert.rejects(() => deleteCategory(dir, "social"), /cannot be deleted/i);

    // Duplicate built-in creates editable custom category
    const { category: dup } = await duplicateCategory(dir, "social");
    assert.equal(dup.builtin, false);
    assert.equal(dup.name, "Social Media Copy");

    // Unique trimmed name ignoring case
    await assert.rejects(
      () => saveCategory(dir, { name: "  social media copy  ", apps: [], sites: [] }),
      /already exists/i,
    );

    // Create a preset referencing the custom category
    const { preset } = await savePreset(dir, {
      name: "Custom Flow",
      config: {
        goal: "Ship Feature",
        durationMin: 45,
        mode: "block",
        apps: [],
        sites: [],
        categoryIds: [dup.id, "email"],
        curtain: false,
      },
    });
    assert.deepEqual(preset.config.categoryIds, [dup.id, "email"]);

    // Delete custom category strips reference from saved preset
    const { catalog: afterDel, affectedPresets } = await deleteCategory(dir, dup.id);
    assert.deepEqual(affectedPresets, ["Custom Flow"]);
    const updatedPreset = afterDel.presets.find((p) => p.id === preset.id);
    assert.deepEqual(updatedPreset?.config.categoryIds, ["email"]);

    // Seed presets are deletable
    const afterSeedDel = await deletePreset(dir, "morning-journal-20m");
    assert.equal(
      afterSeedDel.presets.some((p) => p.id === "morning-journal-20m"),
      false,
    );

    // Hooks CRUD + reject self-target
    await assert.rejects(
      () =>
        saveHook(dir, {
          name: "Bad Loop",
          enabled: true,
          event: "onStart",
          target: {
            kind: "extension",
            ownerOrAuthorName: "aesadde",
            extensionName: "deep-work-focus",
            name: "focus-api",
          },
        }),
      /cannot target Deep Work Focus/i,
    );

    await assert.rejects(
      () =>
        saveHook(dir, {
          name: "Wake Loop",
          enabled: true,
          event: "onStart",
          target: { kind: "deeplink", url: "raycast://extensions/aesadde/deep-work-focus/focus-api" },
        }),
      /cannot target Deep Work Focus/i,
    );

    const { hook } = await saveHook(dir, {
      name: "Notify Start",
      enabled: false,
      event: "onStart",
      target: { kind: "shortcut", name: "Focus DND" },
    });
    assert.equal(hook.enabled, false);
    const toggled = await setHookEnabled(dir, hook.id, true);
    assert.equal(toggled.hooks[0]?.enabled, true);
    const afterHookDel = await deleteHook(dir, hook.id);
    assert.equal(afterHookDel.hooks.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("catalog recovers abandoned lock from dead PID and rejects unknown version without overwriting", async () => {
  const dir = makeTempDir();
  try {
    // Plant an abandoned catalog.lock owned by a non-existent PID
    const lockDir = path.join(dir, "catalog.lock");
    fs.mkdirSync(lockDir, { mode: 0o700 });
    fs.writeFileSync(path.join(lockDir, "owner.json"), JSON.stringify({ pid: 999999, at: Date.now() - 5000 }));

    const cat = await loadCatalog(dir);
    assert.equal(cat.v, 1);

    // Overwrite catalog.json with future v99 -> must throw without overwriting
    const futurePayload = JSON.stringify({ v: 99, rev: 1, categories: [], presets: [], hooks: [] });
    fs.writeFileSync(path.join(dir, "catalog.json"), futurePayload);
    await assert.rejects(() => loadCatalog(dir), /Unsupported catalog version/);
    assert.equal(fs.readFileSync(path.join(dir, "catalog.json"), "utf8"), futurePayload);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
