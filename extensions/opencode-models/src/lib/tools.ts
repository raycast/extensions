import type { AI } from "@raycast/api";
import type { BridgeToolSpec } from "./bridge-plugin.ts";

const MAX_WIRE_TOOL_NAME_LEN = 64;

export interface PreparedToolSet {
  tools: BridgeToolSpec[];
  toWire: Map<string, string>;
  fromWire: Map<string, string>;
}

export interface NormalizedToolOutput {
  content: Array<{ type: "text"; text: string }>;
  isError: boolean;
  errorText?: string;
}

/**
 * Computes a deterministic 32-bit FNV-1a hex digest (8 lowercase hex chars).
 */
export function fnv1a32Hex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function normalizeSchema(inputSchema: unknown): Record<string, unknown> {
  if (inputSchema && typeof inputSchema === "object" && !Array.isArray(inputSchema)) {
    return {
      type: "object",
      properties: {},
      ...(inputSchema as Record<string, unknown>),
    };
  }
  return { type: "object", properties: {} };
}

function makeWireName(originalName: string, used: Set<string>): string {
  const sanitized = originalName.replace(/[^a-zA-Z0-9_-]/g, "_") || "tool";
  if (sanitized === originalName && sanitized.length <= MAX_WIRE_TOOL_NAME_LEN && !used.has(sanitized)) {
    return sanitized;
  }

  const hash = fnv1a32Hex(originalName);
  const prefix = sanitized.slice(0, MAX_WIRE_TOOL_NAME_LEN - 9); // leave room for `_` + 8 hex chars
  let candidate = `${prefix}_${hash}`;
  let counter = 1;
  while (used.has(candidate)) {
    const suffix = `_${hash}${counter}`;
    candidate = `${sanitized.slice(0, MAX_WIRE_TOOL_NAME_LEN - suffix.length)}${suffix}`;
    counter++;
  }
  return candidate;
}

/**
 * Normalises Raycast AI.ModelToolSet entries into bounded, collision-free,
 * deterministically sorted tool specifications for OpenCode's context hook.
 */
export function prepareToolDefinitions(toolSet?: AI.ModelToolSet): PreparedToolSet {
  const toWire = new Map<string, string>();
  const fromWire = new Map<string, string>();
  const tools: BridgeToolSpec[] = [];

  if (!toolSet) {
    return { tools, toWire, fromWire };
  }

  const usedWireNames = new Set<string>();
  const entries = Object.entries(toolSet).sort(([a], [b]) => a.localeCompare(b));

  for (const [originalName, tool] of entries) {
    const wireName = makeWireName(originalName, usedWireNames);
    usedWireNames.add(wireName);
    toWire.set(originalName, wireName);
    fromWire.set(wireName, originalName);

    tools.push({
      wireName,
      description: typeof tool?.description === "string" ? tool.description : "",
      inputSchema: normalizeSchema(tool?.inputSchema),
    });
  }

  tools.sort((a, b) => a.wireName.localeCompare(b.wireName));
  return { tools, toWire, fromWire };
}

/**
 * Restores a Raycast tool name from an OpenCode wire tool name (also guarding against accidental rc_ prefixes).
 */
export function restoreToolName(wireName: string, fromWire: ReadonlyMap<string, string>): string {
  const exact = fromWire.get(wireName);
  if (exact) return exact;
  if (wireName.startsWith("rc_")) {
    const stripped = fromWire.get(wireName.slice(3));
    if (stripped) return stripped;
  }
  return wireName;
}

function serializeValueToText(value: unknown): string {
  if (typeof value === "string") {
    return value.length > 0 ? value : "(empty)";
  }
  if (value === undefined) {
    return "null";
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/**
 * Normalises Raycast tool-result `output` shapes into non-empty OpenCode ToolContent text items.
 */
export function normalizeToolResultOutput(output: unknown): NormalizedToolOutput {
  if (output && typeof output === "object" && !Array.isArray(output)) {
    const rec = output as Record<string, unknown>;
    if (rec.type === "error-text" || rec.type === "error-json") {
      const errorText = serializeValueToText(rec.value);
      return {
        isError: true,
        errorText,
        content: [{ type: "text", text: errorText }],
      };
    }

    if (rec.type === "json" || rec.type === "text") {
      const text = serializeValueToText(rec.value);
      return {
        isError: false,
        content: [{ type: "text", text }],
      };
    }

    if (rec.type === "content" && Array.isArray(rec.value)) {
      const texts = rec.value.map((item) => {
        if (item && typeof item === "object" && "text" in item && typeof item.text === "string") {
          return { type: "text" as const, text: item.text || "(empty)" };
        }
        return { type: "text" as const, text: serializeValueToText(item) };
      });
      return {
        isError: false,
        content: texts.length > 0 ? texts : [{ type: "text", text: "null" }],
      };
    }
  }

  return {
    isError: false,
    content: [{ type: "text", text: serializeValueToText(output) }],
  };
}
