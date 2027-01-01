import path from "node:path";
import { ConfigDocument, JsonObject, readConfigFile } from "./config-file";
import { mergeLayers, MergeResult } from "./merge";
import { migrateConfig } from "./migrations";
import {
  cliConfigFile,
  ConfigLayer,
  contractHome,
  findConfigFile,
  globalLayer,
  PathEnv,
  resolveLayers,
  systemLayer,
} from "./paths";
import type { LoadedSchema, SchemaKind } from "./schema-store";
import { checkHealth, ConfigHealth } from "./summary";

/**
 * A scope is one editable config file: the global config, the CLI/TUI settings, the system config,
 * or one of a project's two config files (`opencode.json` and `.opencode/opencode.json`).
 */

export type ScopeKind = "global" | "cli" | "system" | "project" | "dot-dir";

export interface Scope {
  /** Matches the id of the scope's layer in `resolveLayers` (or "cli"). */
  id: string;
  kind: ScopeKind;
  fileKind: SchemaKind;
  title: string;
  path: string;
  exists: boolean;
  duplicates: string[];
  readOnly: boolean;
  projectDir?: string;
}

export function globalScopes(options: PathEnv = {}): Scope[] {
  const global = globalLayer(options);
  const cli = cliConfigFile(options);
  const system = systemLayer(options);
  return [
    { ...pick(global), id: "global", kind: "global", fileKind: "opencode", title: "Global Config", readOnly: false },
    { ...cli, id: "cli", kind: "cli", fileKind: "cli", title: "CLI & TUI Settings", readOnly: false },
    { ...pick(system), id: "system", kind: "system", fileKind: "opencode", title: "System Config", readOnly: true },
  ];
}

function pick(layer: ConfigLayer) {
  return { path: layer.path, exists: layer.exists, duplicates: layer.duplicates };
}

/** Both config files of a project directory, whether or not they exist. */
export function projectScopes(projectDir: string, options: PathEnv = {}): Scope[] {
  const dir = path.resolve(projectDir);
  const name = path.basename(dir) || dir;
  const direct = findConfigFile(dir, "opencode", options);
  const dotDir = findConfigFile(path.join(dir, ".opencode"), "opencode", options);
  return [
    {
      ...direct,
      id: `project:${dir}`,
      kind: "project",
      fileKind: "opencode",
      title: name,
      readOnly: false,
      projectDir: dir,
    },
    {
      ...dotDir,
      id: `dot-dir:${dir}`,
      kind: "dot-dir",
      fileKind: "opencode",
      title: name,
      readOnly: false,
      projectDir: dir,
    },
  ];
}

/** Short label for a scope's file, e.g. "opencode.json" or ".opencode/opencode.json". */
export function scopeFileLabel(scope: Scope): string {
  if (scope.projectDir) return path.relative(scope.projectDir, scope.path);
  return contractHome(scope.path);
}

/** Name shown for a scope, e.g. "Global Config" or "acme · .opencode/opencode.json". */
export function scopeDisplayName(scope: Scope): string {
  return scope.projectDir ? `${scope.title} · ${scopeFileLabel(scope)}` : scope.title;
}

/** The layers OpenCode would combine for this scope, lowest precedence first. */
export function layersForScope(scope: Scope, options: PathEnv = {}): ConfigLayer[] {
  if (scope.kind === "cli") return [];
  return resolveLayers(scope.projectDir, options);
}

export function layerLabel(layer: ConfigLayer): string {
  switch (layer.kind) {
    case "global":
      return "Global config";
    case "system":
      return "System config";
    default:
      return contractHome(layer.path);
  }
}

export interface ScopeState {
  scope: Scope;
  doc: ConfigDocument;
  schema: LoadedSchema;
  health: ConfigHealth;
  layers: ConfigLayer[];
  /** Effective config across all layers. Absent for the CLI settings, which have no layers. */
  merged?: MergeResult;
  /** Parsed data of every layer, in precedence order (lowest first). */
  layerDocs: { layer: ConfigLayer; data: JsonObject }[];
}

export async function loadScopeState(
  scope: Scope,
  loadSchema: (kind: SchemaKind) => Promise<LoadedSchema>,
  options: PathEnv = {},
): Promise<ScopeState> {
  const [schema, doc] = await Promise.all([loadSchema(scope.fileKind), readConfigFile(scope.path)]);
  const layers = layersForScope(scope, options);
  let merged: MergeResult | undefined;
  let layerDocs: ScopeState["layerDocs"] = [];
  if (layers.length > 0) {
    const docs = await Promise.all(
      layers.map((layer) => (layer.path === scope.path ? doc : readConfigFile(layer.path))),
    );
    // OpenCode still reads V1 keys (`agent`, `provider`…), so the other files and the effective
    // config are seen through a read-only V2 copy. This file keeps its own keys, for edits.
    const v2 = (data: JsonObject) => migrateConfig(data).data;
    const raw = layers.map((_, i) => (docs[i].errors.length ? {} : docs[i].data));
    layerDocs = layers.map((layer, i) => ({ layer, data: layer.id === scope.id ? raw[i] : v2(raw[i]) }));
    merged = mergeLayers(layers.map((layer, i) => ({ id: layer.id, data: v2(raw[i]) })));
  }
  const fresh = { ...scope, exists: doc.exists };
  return { scope: fresh, doc, schema, health: checkHealth(doc, schema.schema), layers, merged, layerDocs };
}
