import type { JsonObject, JsonPath } from "./config-file";

/**
 * Computes the effective configuration OpenCode sees for a set of layers, and remembers which
 * layer each value came from so the UI can say "set in ~/Projects/acme/opencode.json" or
 * "overridden by .opencode/opencode.json".
 *
 * Rules (https://opencode.ai/docs/config/, /agents/, /mcp-servers/):
 *  - objects deep-merge, later layers win for scalars;
 *  - list-like settings (plugins, skills, instructions, permissions, policies) are combined;
 *  - an MCP server with the same name replaces the whole earlier entry.
 */

export interface LayerData {
  id: string;
  data: JsonObject;
}

export interface MergeResult {
  value: JsonObject;
  /**
   * JSON pointer → ids of the layers that contributed, in order (the last one wins). A plain
   * object, not a Map, so the result survives being cached as JSON by `useCachedPromise`.
   */
  sources: Record<string, string[]>;
}

const CONCAT_TOP_LEVEL = new Set(["plugins", "plugin", "skills", "instructions", "permissions", "policies"]);

/** Paths (with `*` wildcards) whose objects replace earlier ones instead of merging. */
const REPLACE_WHOLE: string[][] = [
  ["mcp", "servers", "*"],
  ["mcp", "*"],
];

export function toPointer(jsonPath: JsonPath): string {
  return jsonPath.map((k) => "/" + String(k).replace(/~/g, "~0").replace(/\//g, "~1")).join("");
}

function isPlainObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function matches(pattern: string[], jsonPath: JsonPath): boolean {
  return pattern.length === jsonPath.length && pattern.every((p, i) => p === "*" || p === String(jsonPath[i]));
}

function replacesWhole(jsonPath: JsonPath): boolean {
  // `mcp.timeout` is a settings object, not a server.
  if (jsonPath[0] === "mcp" && (jsonPath[1] === "timeout" || jsonPath[1] === "servers") && jsonPath.length === 2) {
    return false;
  }
  return REPLACE_WHOLE.some((pattern) => matches(pattern, jsonPath));
}

function concatenates(jsonPath: JsonPath): boolean {
  if (jsonPath.length === 0) return false;
  if (CONCAT_TOP_LEVEL.has(String(jsonPath[0]))) return true;
  return jsonPath[jsonPath.length - 1] === "permissions";
}

function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

export function mergeLayers(layers: LayerData[]): MergeResult {
  const sources: Record<string, string[]> = {};

  const clearBelow = (pointer: string) => {
    for (const key of Object.keys(sources)) {
      if (key === pointer || key.startsWith(pointer + "/")) delete sources[key];
    }
  };
  const add = (pointer: string, layer: string) => {
    const list = Object.hasOwn(sources, pointer) ? sources[pointer] : [];
    if (list[list.length - 1] !== layer) list.push(layer);
    sources[pointer] = list;
  };
  const recordAll = (value: unknown, jsonPath: JsonPath, layer: string) => {
    add(toPointer(jsonPath), layer);
    if (isPlainObject(value)) {
      for (const [k, v] of Object.entries(value)) recordAll(v, [...jsonPath, k], layer);
    }
  };

  const merge = (base: unknown, incoming: unknown, jsonPath: JsonPath, layer: string): unknown => {
    const pointer = toPointer(jsonPath);
    if (isPlainObject(incoming) && !replacesWhole(jsonPath)) {
      let start: JsonObject;
      if (isPlainObject(base)) {
        start = base;
      } else {
        if (jsonPath.length > 0) clearBelow(pointer);
        start = {};
      }
      if (jsonPath.length > 0) add(pointer, layer);
      const out: JsonObject = { ...start };
      for (const [key, value] of Object.entries(incoming)) {
        out[key] = merge(start[key], value, [...jsonPath, key], layer);
      }
      return out;
    }
    if (Array.isArray(incoming) && Array.isArray(base) && concatenates(jsonPath)) {
      add(pointer, layer);
      return [...base, ...clone(incoming)];
    }
    clearBelow(pointer);
    recordAll(incoming, jsonPath, layer);
    return clone(incoming);
  };

  let value: JsonObject = {};
  for (const layer of layers) {
    const { $schema: _schema, ...data } = layer.data;
    void _schema;
    value = merge(value, data, [], layer.id) as JsonObject;
  }
  return { value, sources };
}

/** Layer ids that set a value, the effective one last. Empty when nothing sets it. */
export function sourcesOf(result: MergeResult, jsonPath: JsonPath): string[] {
  const pointer = toPointer(jsonPath);
  return Object.hasOwn(result.sources, pointer) ? result.sources[pointer] : [];
}

/** The layer whose value wins at a path, if any. */
export function winningLayer(result: MergeResult, jsonPath: JsonPath): string | undefined {
  const list = sourcesOf(result, jsonPath);
  return list[list.length - 1];
}
