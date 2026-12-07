import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { previewTransform } from "../src/lib/change-preview";
import {
  applyPreset,
  BUILT_IN_PRESETS,
  containsPreset,
  envNameFor,
  freePresetId,
  mergeInto,
  modesFor,
  parsePreset,
  pickKeys,
  Preset,
  presetStatus,
  readPresetDir,
  replacedKeys,
  scrubSecrets,
  serializePreset,
} from "../src/lib/presets";
import { validateConfig } from "../src/lib/validate";
import { loadBundledSchema, tempDir } from "./helpers";

const schema = loadBundledSchema("config");
const cliSchema = loadBundledSchema("cli");

const safe = BUILT_IN_PRESETS.find((p) => p.id === "builtin:safe-mode")!;

describe("built-in presets", () => {
  it("are valid OpenCode config", () => {
    for (const preset of BUILT_IN_PRESETS) {
      const s = preset.kind === "cli" ? cliSchema : schema;
      expect(validateConfig(s, preset.config).issues, preset.name).toEqual([]);
    }
  });

  it("offer only a reset for empty presets", () => {
    expect(modesFor(BUILT_IN_PRESETS.find((p) => p.id === "builtin:minimal")!)).toEqual(["replace-all"]);
    expect(modesFor(safe)[0]).toBe("replace-sections");
  });
});

describe("applying", () => {
  const data = {
    $schema: "https://opencode.ai/config.json",
    model: "a/b",
    permission: { bash: "allow" },
    permissions: [{ action: "shell", resource: "ls *", effect: "allow" }],
    policies: [{ action: "tool.use", resource: "x", effect: "deny" }],
    providers: { p: { name: "P", models: { m: {} } } },
  };

  it("merges objects and appends list items without duplicates", () => {
    expect(mergeInto({ a: { b: 1, c: [1, 2] } }, { a: { d: 2, c: [2, 3] } })).toEqual({
      a: { b: 1, c: [1, 2, 3], d: 2 },
    });
    // A repeated item moves to the end, so the preset's rules still come last.
    expect(mergeInto([1, 2, 3], [1])).toEqual([2, 3, 1]);
  });

  it("merge keeps everything and puts the preset's rules last", () => {
    const out = applyPreset(data, safe, "merge", schema);
    expect(out.model).toBe("a/b");
    expect(out.permission).toEqual({ bash: "allow" });
    expect((out.permissions as unknown[]).slice(0, 1)).toEqual(data.permissions);
    expect((out.permissions as unknown[]).length).toBe(1 + (safe.config.permissions as unknown[]).length);
  });

  it("replace-sections replaces the whole Permissions section, outdated keys included", () => {
    expect(replacedKeys(safe, schema).sort()).toEqual(["permission", "permissions", "policies", "tools"]);
    const out = applyPreset(data, safe, "replace-sections", schema);
    expect(out).toEqual({
      $schema: data.$schema,
      model: "a/b",
      providers: data.providers,
      permissions: safe.config.permissions,
    });
  });

  it("replace-all keeps only $schema", () => {
    const minimal = BUILT_IN_PRESETS.find((p) => p.id === "builtin:minimal")!;
    expect(applyPreset(data, minimal, "replace-all", schema)).toEqual({ $schema: data.$schema });
  });

  it("merging local models into existing providers keeps them", () => {
    const local = BUILT_IN_PRESETS.find((p) => p.id === "builtin:local-models")!;
    const out = applyPreset(data, local, "merge", schema);
    expect(Object.keys(out.providers as object).sort()).toEqual(["lmstudio", "ollama", "p"]);
  });
});

describe("status", () => {
  it("checks whether a file still contains a preset", () => {
    expect(containsPreset({ a: 1, b: [3, { x: 1 }] }, { b: [{ x: 1 }] })).toBe(true);
    expect(containsPreset({ b: [{ x: 1, y: 2 }] }, { b: [{ x: 1 }] })).toBe(false);
    expect(containsPreset({ a: 2 }, { a: 1 })).toBe(false);
  });

  it("is active, modified or matching", () => {
    const applied = applyPreset({}, safe, "merge", schema);
    const record = { presetId: safe.id, mode: "merge" as const, appliedAt: "" };
    expect(presetStatus(safe, applied, record)).toBe("active");
    expect(presetStatus(safe, { permissions: [] }, record)).toBe("modified");
    expect(presetStatus(safe, applied, undefined)).toBe("matches");
    expect(presetStatus(safe, {}, undefined)).toBeUndefined();
    const minimal = BUILT_IN_PRESETS.find((p) => p.id === "builtin:minimal")!;
    const reset = { presetId: minimal.id, mode: "replace-all" as const, appliedAt: "" };
    expect(presetStatus(minimal, { $schema: "x" }, reset)).toBe("active");
    expect(presetStatus(minimal, { $schema: "x", model: "a/b" }, reset)).toBe("modified");
  });

  it("knows a later rule overrides a preset's rule", () => {
    const applied = applyPreset({}, safe, "merge", schema) as { permissions: unknown[] };
    const record = { presetId: safe.id, mode: "merge" as const, appliedAt: "" };
    const allowShell = { action: "shell", resource: "*", effect: "allow" };
    const allowGit = { action: "shell", resource: "git status", effect: "allow" };
    const askRead = { action: "read", resource: "*", effect: "ask" };
    // Appended after the preset: shell is no longer restricted.
    expect(presetStatus(safe, { permissions: [...applied.permissions, allowShell] }, record)).toBe("modified");
    expect(presetStatus(safe, { permissions: [...applied.permissions, allowGit] }, record)).toBe("modified");
    // Before the preset, or unrelated: the preset still wins.
    expect(presetStatus(safe, { permissions: [allowShell, ...applied.permissions] }, record)).toBe("active");
    expect(presetStatus(safe, { permissions: [...applied.permissions, askRead] }, record)).toBe("active");
    // The preset's own rules reordered.
    expect(presetStatus(safe, { permissions: [...applied.permissions].reverse() }, record)).toBe("modified");
  });

  it("keeps a preset's own exceptions after its broad rules", () => {
    const reviewer = BUILT_IN_PRESETS.find((p) => p.id === "builtin:read-only-reviewer")!;
    const applied = applyPreset({}, reviewer, "merge", schema);
    expect(presetStatus(reviewer, applied, { presetId: reviewer.id, mode: "merge", appliedAt: "" })).toBe("active");
  });
});

describe("creating presets", () => {
  it("replaces plain-text secrets with env references, or removes them", () => {
    const config = {
      providers: { acme: { settings: { apiKey: "sk-1234567890", baseURL: "https://x" } } },
      mcp: { servers: { s: { type: "remote", url: "https://y", headers: { Authorization: "{env:TOKEN}" } } } },
    };
    const env = scrubSecrets(config, "env");
    expect(env.config.providers).toEqual({
      acme: { settings: { apiKey: "{env:ACME_API_KEY}", baseURL: "https://x" } },
    });
    expect(env.replaced).toEqual([{ path: "providers.acme.settings.apiKey", env: "ACME_API_KEY" }]);
    expect(JSON.stringify(env.config)).not.toContain("sk-123");
    const removed = scrubSecrets(config, "remove");
    expect(removed.config.providers).toEqual({ acme: { settings: { baseURL: "https://x" } } });
    // The input is not changed.
    expect(config.providers.acme.settings.apiKey).toBe("sk-1234567890");
  });

  it("makes env names from paths", () => {
    expect(envNameFor(["providers", "my-co", "settings", "apiKey"])).toBe("MY_CO_API_KEY");
    expect(envNameFor(["mcp", "servers", "gh", "headers", "Authorization"])).toBe("GH_AUTHORIZATION");
  });

  it("picks keys without $schema", () => {
    expect(pickKeys({ $schema: "x", a: 1, b: 2 }, ["$schema", "a", "c"])).toEqual({ a: 1 });
  });
});

describe("preset files", () => {
  it("round-trips through JSON", () => {
    const preset: Preset = { id: "x", name: "X", description: "d", kind: "cli", config: { theme: { name: "nord" } } };
    expect(parsePreset(serializePreset(preset), "x", "x")).toEqual({ ...preset, defaultMode: undefined });
  });

  it("imports a plain config file", () => {
    const preset = parsePreset(
      JSON.stringify({ $schema: "https://opencode.ai/v2/cli.json", mouse: false }),
      "f",
      "My TUI",
    );
    expect(preset).toEqual({ id: "f", name: "My TUI", kind: "cli", config: { mouse: false } });
    expect(() => parsePreset("[1]", "f", "f")).toThrow(/object/);
    expect(() => parsePreset("{", "f", "f")).toThrow(/JSON/);
  });

  it("imports a config file with comments and trailing commas", () => {
    const text = '{\n  // my setup\n  "$schema": "https://opencode.ai/config.json",\n  "model": "a/b",\n}\n';
    expect(parsePreset(text, "f", "Mine").config).toEqual({ model: "a/b" });
  });

  it("reads a folder and finds free names", async () => {
    const dir = tempDir();
    fs.writeFileSync(path.join(dir, "safe.json"), serializePreset({ ...safe, id: "safe" }));
    fs.writeFileSync(path.join(dir, "broken.json"), "{");
    const { presets, errors } = await readPresetDir(dir);
    expect(presets.map((p) => p.name)).toEqual(["Safe Mode"]);
    expect(errors.map((e) => e.file)).toEqual(["broken.json"]);
    expect(await freePresetId(dir, "Safe")).toBe("safe-2");
    expect(await freePresetId(dir, "Team Rules!")).toBe("team-rules");
  });
});

describe("previewTransform", () => {
  it("previews applying a preset with minimal edits, keeping comments", async () => {
    const dir = tempDir();
    const file = path.join(dir, "opencode.jsonc");
    fs.writeFileSync(file, '{\n  // keep me\n  "model": "a/b",\n  "permission": { "bash": "allow" }\n}\n');
    const preview = await previewTransform(file, schema, "opencode", (data) =>
      applyPreset(data, safe, "replace-sections", schema),
    );
    expect(preview.newIssues).toEqual([]);
    expect(preview.creates).toBe(false);
    expect(preview.diff.text).toContain("// keep me");
    expect(preview.diff.text).toMatch(/-\s+"permission"/);
    expect(preview.changes.map((c) => c.path.join("."))).toEqual(["permission", "permissions"]);
  });

  it("creates a missing file", async () => {
    const file = path.join(tempDir(), "opencode.json");
    const preview = await previewTransform(file, schema, "opencode", (data) =>
      applyPreset(data, safe, "merge", schema),
    );
    expect(preview.creates).toBe(true);
    expect(preview.diff.added).toBeGreaterThan(0);
  });
});
