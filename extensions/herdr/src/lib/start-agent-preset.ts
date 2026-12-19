import type { AgentDestination } from "./agent-destination";
import { AGENT_KINDS, type AgentKind, type HerdrTarget } from "./types";

export interface StartAgentPreset {
  kind?: AgentKind;
  name?: string;
  destination?: AgentDestination;
  cwd?: string;
  arguments?: string;
  prompt?: string;
  focusAfter?: boolean;
  /** Full target identity. Raw pane/tab IDs only mean something on this server. */
  target?: HerdrTarget;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAgentKind(value: unknown): value is AgentKind {
  return typeof value === "string" && (AGENT_KINDS as readonly string[]).includes(value);
}

function isDestination(value: unknown): value is AgentDestination {
  return (
    value === "new-workspace" ||
    value === "split-right" ||
    value === "split-down" ||
    (typeof value === "string" && (value.startsWith("pane:") || value.startsWith("tab:")))
  );
}

function isTarget(value: unknown): value is HerdrTarget {
  if (!isRecord(value) || typeof value.key !== "string" || typeof value.label !== "string") return false;
  if (value.kind === "local") return typeof value.session === "string";
  if (value.kind !== "machine") return false;
  return (
    typeof value.session === "string" && typeof value.machineId === "string" && typeof value.machineTarget === "string"
  );
}

export function normalizeStartAgentPreset(value: unknown): StartAgentPreset {
  if (!isRecord(value)) return {};

  const preset: StartAgentPreset = {};
  if (isAgentKind(value.kind)) preset.kind = value.kind;
  if (typeof value.name === "string") preset.name = value.name;
  if (isDestination(value.destination)) preset.destination = value.destination;
  if (typeof value.cwd === "string") preset.cwd = value.cwd;
  if (typeof value.arguments === "string") preset.arguments = value.arguments;
  if (typeof value.prompt === "string") preset.prompt = value.prompt;
  if (typeof value.focusAfter === "boolean") preset.focusAfter = value.focusAfter;
  if (isTarget(value.target)) preset.target = value.target;
  return preset;
}

export function mergeStartAgentPresets(...values: unknown[]): StartAgentPreset {
  const merged: Record<string, unknown> = {};
  for (const value of values) {
    if (!isRecord(value)) continue;
    for (const [key, entry] of Object.entries(value)) {
      if (entry !== undefined && entry !== "") merged[key] = entry;
    }
  }
  return normalizeStartAgentPreset(merged);
}
