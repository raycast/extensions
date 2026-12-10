import fs from "node:fs/promises";
import path from "node:path";
import { getAt, JsonObject, JsonPath, parseConfigText } from "./config-file";
import type { RootSchema } from "./schema";
import type { SchemaKind } from "./schema-store";
import { sectionOfKey } from "./sections";
import { findSecrets, isReference } from "./secrets";

/**
 * Presets: named partial configs that can be applied to any config file of the same kind.
 *
 * Apply modes:
 * - "merge": objects are merged key by key, values in the preset win, list items are added
 *   (without duplicates). Nothing in the file is removed.
 * - "replace-sections": every section the preset touches (e.g. Permissions & Policies) is replaced
 *   by the preset's keys; other sections stay as they are. Outdated keys of those sections go too,
 *   so they can't keep applying next to the preset.
 * - "replace-all": the file is reset to the preset (only `$schema` is kept).
 */

export type ApplyMode = "merge" | "replace-sections" | "replace-all";

export interface Preset {
  /** File name without extension, or `builtin:<id>`. */
  id: string;
  name: string;
  description?: string;
  kind: SchemaKind;
  config: JsonObject;
  /** Mode offered first. */
  defaultMode?: ApplyMode;
  builtIn?: boolean;
  /** Shown before applying (e.g. YOLO). */
  warning?: string;
}

export const PRESET_VERSION = 1;

function isObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && deepEqual(a[k], b[k]));
  }
  return false;
}

function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

// ---------------------------------------------------------------------------------------------
// Applying
// ---------------------------------------------------------------------------------------------

/** Merge `patch` into `base`: objects key by key, lists gain the items they don't have yet. */
export function mergeInto(base: unknown, patch: unknown): unknown {
  if (isObject(base) && isObject(patch)) {
    const out: JsonObject = { ...base };
    for (const [key, value] of Object.entries(patch)) out[key] = mergeInto(base[key], value);
    return out;
  }
  if (Array.isArray(base) && Array.isArray(patch)) {
    const out = [...base];
    // Items already present are moved to the end, so for ordered rules the preset still wins.
    for (const item of patch) {
      const index = out.findIndex((existing) => deepEqual(existing, item));
      if (index >= 0) out.splice(index, 1);
      out.push(clone(item));
    }
    return out;
  }
  return clone(patch);
}

/** Top-level keys a preset replaces in "replace-sections" mode: all keys of each section it touches. */
export function replacedKeys(preset: Preset, schema: RootSchema): string[] {
  const keys = new Set<string>();
  for (const key of Object.keys(preset.config)) {
    if (key === "$schema") continue;
    const section = sectionOfKey(preset.kind, schema, key);
    for (const k of section?.keys ?? [key]) keys.add(k);
    keys.add(key);
  }
  return [...keys];
}

export function applyPreset(data: JsonObject, preset: Preset, mode: ApplyMode, schema: RootSchema): JsonObject {
  const config = clone(preset.config);
  delete config.$schema;
  switch (mode) {
    case "merge":
      return mergeInto(data, config) as JsonObject;
    case "replace-sections": {
      const out: JsonObject = { ...data };
      for (const key of replacedKeys(preset, schema)) delete out[key];
      return { ...out, ...config };
    }
    case "replace-all":
      return { ...(data.$schema !== undefined ? { $schema: data.$schema } : {}), ...config };
  }
}

// ---------------------------------------------------------------------------------------------
// Status: is a preset still in effect in a file?
// ---------------------------------------------------------------------------------------------

type RuleLike = { action: string; resource?: unknown; effect: string };

function isRule(value: unknown): value is RuleLike {
  return isObject(value) && typeof value.action === "string" && typeof value.effect === "string";
}

function globToRegExp(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");
  return new RegExp(`^${escaped}$`);
}

/** Whether two wildcard patterns can match the same text (an approximation: one covers the other). */
function patternsOverlap(a: string, b: string): boolean {
  return a === b || globToRegExp(a).test(b) || globToRegExp(b).test(a);
}

function resourceOf(rule: RuleLike): string {
  return typeof rule.resource === "string" ? rule.resource : "*";
}

/**
 * Ordered rules (permissions, policies): the last matching rule wins. The preset is in effect
 * when its rules are all there, in its order, and no later rule from elsewhere can override one.
 */
function rulesInEffect(data: unknown[], patch: RuleLike[]): boolean {
  let previous = -1;
  for (const rule of patch) {
    let index = -1;
    data.forEach((existing, i) => {
      if (deepEqual(existing, rule)) index = i;
    });
    if (index < 0 || index < previous) return false;
    previous = index;
    const overridden = data
      .slice(index + 1)
      .some(
        (later) =>
          isRule(later) &&
          !patch.some((own) => deepEqual(own, later)) &&
          later.effect !== rule.effect &&
          patternsOverlap(later.action, rule.action) &&
          patternsOverlap(resourceOf(later), resourceOf(rule)),
      );
    if (overridden) return false;
  }
  return true;
}

/**
 * True when everything the preset sets is still in effect in `data`. List items may be in any
 * order, except rule lists, where order decides which rule applies.
 */
export function containsPreset(data: unknown, patch: unknown): boolean {
  if (isObject(patch)) {
    if (!isObject(data)) return false;
    return Object.entries(patch).every(([key, value]) => key === "$schema" || containsPreset(data[key], value));
  }
  if (Array.isArray(patch)) {
    if (!Array.isArray(data)) return false;
    if (patch.length > 0 && patch.every(isRule)) return rulesInEffect(data, patch);
    return patch.every((item) =>
      data.some((existing) => containsPreset(existing, item) && containsPreset(item, existing)),
    );
  }
  return deepEqual(data, patch);
}

export interface ActiveRecord {
  presetId: string;
  mode: ApplyMode;
  appliedAt: string;
}

export type PresetStatus = "active" | "modified" | "matches" | undefined;

/**
 * "active": applied here last and still in effect. "modified": applied here last, but the file
 * was changed since so it no longer contains the preset. "matches": never applied here, but the
 * file already contains everything it sets.
 */
export function presetStatus(preset: Preset, data: JsonObject, record: ActiveRecord | undefined): PresetStatus {
  const contained = Object.keys(preset.config).some((k) => k !== "$schema") && containsPreset(data, preset.config);
  if (record?.presetId === preset.id) {
    if (record.mode === "replace-all") {
      const rest = { ...data };
      delete rest.$schema;
      const expected = { ...preset.config };
      delete expected.$schema;
      return deepEqual(rest, expected) ? "active" : "modified";
    }
    return contained ? "active" : "modified";
  }
  return contained ? "matches" : undefined;
}

// ---------------------------------------------------------------------------------------------
// Creating presets from a config
// ---------------------------------------------------------------------------------------------

export function envNameFor(jsonPath: JsonPath): string {
  const skip = new Set(["providers", "provider", "settings", "options", "mcp", "servers", "headers", "environment"]);
  const name = jsonPath
    .map(String)
    .filter((p) => !skip.has(p))
    .join("_")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
  return /^[A-Z_]/.test(name) ? name : `OPENCODE_${name || "SECRET"}`;
}

export interface SecretHandling {
  config: JsonObject;
  /** Paths whose plain-text values were replaced or removed. */
  replaced: { path: string; env?: string }[];
}

/**
 * Presets never carry credentials: plain-text secrets become `{env:NAME}` references, or are
 * removed. Existing `{env:…}`/`{file:…}` references are kept.
 */
export function scrubSecrets(config: JsonObject, mode: "env" | "remove"): SecretHandling {
  const out = clone(config);
  const replaced: SecretHandling["replaced"] = [];
  for (const finding of findSecrets(out)) {
    const parentPath = finding.path.slice(0, -1);
    const key = finding.path[finding.path.length - 1];
    const parent = getAt(out, parentPath) as JsonObject | unknown[] | undefined;
    if (!parent || typeof parent !== "object") continue;
    const value = (parent as Record<string | number, unknown>)[key];
    if (typeof value !== "string" || isReference(value)) continue;
    if (mode === "env") {
      const env = envNameFor(finding.path);
      (parent as Record<string | number, unknown>)[key] = `{env:${env}}`;
      replaced.push({ path: finding.label, env });
    } else {
      if (Array.isArray(parent)) parent.splice(Number(key), 1);
      else delete (parent as JsonObject)[String(key)];
      replaced.push({ path: finding.label });
    }
  }
  return { config: out, replaced };
}

/** The part of a config a preset takes: the given top-level keys, without `$schema`. */
export function pickKeys(data: JsonObject, keys: string[]): JsonObject {
  const out: JsonObject = {};
  for (const key of keys) if (key !== "$schema" && data[key] !== undefined) out[key] = clone(data[key]);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------------------------

export function presetFileName(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "preset"
  );
}

/** The JSON written to disk and exported. */
export function serializePreset(preset: Preset): string {
  const body: JsonObject = {
    version: PRESET_VERSION,
    name: preset.name,
    ...(preset.description ? { description: preset.description } : {}),
    kind: preset.kind,
    ...(preset.defaultMode ? { defaultMode: preset.defaultMode } : {}),
    config: preset.config,
  };
  return JSON.stringify(body, null, 2) + "\n";
}

/**
 * Read a preset file, or a plain `opencode.json`/`cli.json` (imported as a preset of that kind).
 * Throws with a readable message when it's neither.
 */
export function parsePreset(text: string, id: string, fallbackName: string): Preset {
  // Config files are JSONC: comments and trailing commas are allowed, as OpenCode allows them.
  const { data: value, errors } = parseConfigText(text);
  if (errors.some((e) => e.message === "RootIsNotAnObject")) throw new Error("A preset must be a JSON object.");
  if (errors.length > 0) throw new Error(`Not valid JSON: ${errors[0].message} at character ${errors[0].offset}`);
  if (!text.trim()) throw new Error("The file is empty.");
  const modes: ApplyMode[] = ["merge", "replace-sections", "replace-all"];
  if (isObject(value.config)) {
    const kind = value.kind === "cli" ? "cli" : "opencode";
    const config = { ...value.config };
    delete config.$schema;
    return {
      id,
      name: typeof value.name === "string" && value.name.trim() ? value.name.trim() : fallbackName,
      description: typeof value.description === "string" ? value.description : undefined,
      kind,
      config,
      defaultMode: modes.includes(value.defaultMode as ApplyMode) ? (value.defaultMode as ApplyMode) : undefined,
    };
  }
  // A plain config file.
  const schemaUrl = typeof value.$schema === "string" ? value.$schema : "";
  const config = { ...value };
  delete config.$schema;
  return { id, name: fallbackName, kind: /cli\.json/.test(schemaUrl) ? "cli" : "opencode", config };
}

export async function readPresetDir(
  dir: string,
): Promise<{ presets: Preset[]; errors: { file: string; message: string }[] }> {
  const presets: Preset[] = [];
  const errors: { file: string; message: string }[] = [];
  let files: string[] = [];
  try {
    files = (await fs.readdir(dir)).filter((f) => f.endsWith(".json")).sort();
  } catch {
    return { presets, errors };
  }
  for (const file of files) {
    const id = path.basename(file, ".json");
    try {
      presets.push(parsePreset(await fs.readFile(path.join(dir, file), "utf8"), id, id));
    } catch (error) {
      errors.push({ file, message: (error as Error).message });
    }
  }
  return { presets, errors };
}

/** A file name in `dir` not used yet, based on the preset name. */
export async function freePresetId(dir: string, name: string): Promise<string> {
  const base = presetFileName(name);
  for (let i = 1; ; i++) {
    const id = i === 1 ? base : `${base}-${i}`;
    const taken = await fs.stat(path.join(dir, `${id}.json`)).then(
      () => true,
      () => false,
    );
    if (!taken) return id;
  }
}

// ---------------------------------------------------------------------------------------------
// Built-in presets
// ---------------------------------------------------------------------------------------------

const rule = (action: string, resource: string, effect: string) => ({ action, resource, effect });

export const BUILT_IN_PRESETS: Preset[] = [
  {
    id: "builtin:safe-mode",
    name: "Safe Mode",
    description: "Ask before editing files, running commands, fetching web pages or leaving the project.",
    kind: "opencode",
    builtIn: true,
    defaultMode: "replace-sections",
    config: {
      permissions: [
        rule("edit", "*", "ask"),
        rule("shell", "*", "ask"),
        rule("webfetch", "*", "ask"),
        rule("external_directory", "*", "ask"),
      ],
    },
  },
  {
    id: "builtin:read-only-reviewer",
    name: "Read-only Reviewer",
    description: "Never edit files. Allow read-only git commands, ask for every other command.",
    kind: "opencode",
    builtIn: true,
    defaultMode: "replace-sections",
    config: {
      permissions: [
        rule("edit", "*", "deny"),
        rule("shell", "*", "ask"),
        rule("shell", "git status *", "allow"),
        rule("shell", "git diff *", "allow"),
        rule("shell", "git log *", "allow"),
        rule("shell", "git show *", "allow"),
      ],
    },
  },
  {
    id: "builtin:yolo",
    name: "YOLO",
    description: "Allow everything without asking, including reading .env files.",
    kind: "opencode",
    builtIn: true,
    defaultMode: "replace-sections",
    warning:
      "Agents can edit any file and run any command without asking. Use only in a sandbox or a throwaway checkout.",
    config: { permissions: [rule("*", "*", "allow")] },
  },
  {
    id: "builtin:local-models",
    name: "Local Models",
    description: "Ollama and LM Studio as OpenAI-compatible providers on their default ports.",
    kind: "opencode",
    builtIn: true,
    defaultMode: "merge",
    config: {
      providers: {
        ollama: {
          name: "Ollama (local)",
          package: "@opencode/ai/providers/openai-compatible",
          settings: { baseURL: "http://localhost:11434/v1" },
          models: { "qwen2.5-coder:7b": { name: "Qwen 2.5 Coder 7B" }, "llama3.2": { name: "Llama 3.2" } },
        },
        lmstudio: {
          name: "LM Studio (local)",
          package: "@opencode/ai/providers/openai-compatible",
          settings: { baseURL: "http://127.0.0.1:1234/v1" },
        },
      },
    },
  },
  {
    id: "builtin:formatters-lsp",
    name: "Formatters + LSP On",
    description: "Turn on the built-in code formatters and language servers.",
    kind: "opencode",
    builtIn: true,
    defaultMode: "merge",
    config: { formatter: true, lsp: true },
  },
  {
    id: "builtin:minimal",
    name: "Minimal / Reset",
    description: "Remove every setting from the file so OpenCode uses its defaults. A backup is saved first.",
    kind: "opencode",
    builtIn: true,
    defaultMode: "replace-all",
    config: {},
  },
  {
    id: "builtin:cli-minimal",
    name: "Minimal / Reset",
    description: "Remove every TUI setting so OpenCode uses its defaults. A backup is saved first.",
    kind: "cli",
    builtIn: true,
    defaultMode: "replace-all",
    config: {},
  },
];

export const MODE_TITLES: Record<ApplyMode, string> = {
  merge: "Merge",
  "replace-sections": "Replace Sections",
  "replace-all": "Replace Whole File",
};

export const MODE_DESCRIPTIONS: Record<ApplyMode, string> = {
  merge: "Add the preset's settings. Nothing already in the file is removed; list items are added.",
  "replace-sections":
    "Replace each section the preset touches (including outdated keys in it). Other sections stay as they are.",
  "replace-all": "Reset the file to exactly the preset. Only $schema is kept.",
};

/** Modes that make sense for a preset: an empty preset only resets. */
export function modesFor(preset: Preset): ApplyMode[] {
  if (Object.keys(preset.config).length === 0) return ["replace-all"];
  const all: ApplyMode[] = ["merge", "replace-sections", "replace-all"];
  const first = preset.defaultMode ?? "merge";
  return [first, ...all.filter((m) => m !== first)];
}
