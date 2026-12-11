import fs from "fs";
import { readTail } from "@/lib/fs-utils";
import { runFiles } from "@/lib/runs/store";

/** Enough of the log's end to hold the last steps, even with large tool results. */
const TAIL_BYTES = 512 * 1024;
const RECENT_STEPS = 5;
const MAX_THOUGHT = 600;
const MAX_SUMMARY = 160;

export interface ToolStep {
  id: string;
  name: string;
  /** One line taken from the tool's arguments, such as the command it runs. */
  summary: string;
  /** When the assistant message that asked for it was sent, if known. */
  startedAt: Date | null;
  durationMs: number | null;
  failed: boolean;
}

/** What a run is doing, read from the end of its event log. */
export interface RunActivity {
  /** The tool running now, if one started and has not ended yet. */
  currentTool: ToolStep | null;
  /** The last reasoning summary the agent wrote. */
  latestThinking: string | null;
  /** The latest finished tool calls, newest first. */
  recentSteps: ToolStep[];
  /** When the event log last changed. */
  lastEventAt: Date | null;
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** A short, single-line description of a tool call's arguments. */
export function summarizeArgs(args: unknown): string {
  let text = "";
  if (typeof args === "string") text = args;
  else if (isObject(args)) {
    const preferred = ["command", "code", "cmd", "path", "file_path", "query", "url", "pattern"];
    const key =
      preferred.find((name) => typeof args[name] === "string") ??
      Object.keys(args).find((name) => typeof args[name] === "string");
    text = key ? String(args[key]) : JSON.stringify(args);
  }
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const line = lines.find((candidate) => !candidate.startsWith("#")) ?? lines[0] ?? "";
  // Python tool code often wraps a shell command, e.g. `r = await bash("cargo test")`: show the command.
  const shell = /\bbash\(\s*f?(["'])((?:\\.|(?!\1).)*)\1/.exec(line);
  return clip((shell ? shell[2] : line).replace(/\s+/g, " "), MAX_SUMMARY);
}

function thinkingOf(content: unknown): string | null {
  if (!Array.isArray(content)) return null;
  const text = content
    .filter((part) => isObject(part) && part.type === "thinking" && typeof part.thinking === "string")
    .map((part) => String((part as Json).thinking).trim())
    .filter(Boolean)
    .join("\n\n");
  return text ? clip(text, MAX_THOUGHT) : null;
}

function resultFailed(result: unknown): boolean {
  if (!isObject(result)) return false;
  if (result.isError === true) return true;
  const details = result.details;
  return isObject(details) && typeof details.status === "string" && details.status !== "ok";
}

function resultDuration(result: unknown): number | null {
  if (!isObject(result) || !isObject(result.details)) return null;
  const ms = result.details.durationMs;
  return typeof ms === "number" && Number.isFinite(ms) ? ms : null;
}

/**
 * Reads a run's activity from the end of its event log. The text may start in the
 * middle of a line: anything that is not a whole event is skipped.
 */
export function activityFromEvents(text: string, lastEventAt: Date | null): RunActivity {
  const started = new Map<string, ToolStep>();
  const finished: ToolStep[] = [];
  /** When the assistant message holding each tool call was sent. */
  const requestedAt = new Map<string, Date>();
  let latestThinking: string | null = null;

  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let event: unknown;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isObject(event)) continue;
    switch (event.type) {
      case "turn_start":
        // A new turn means the previous turn's tools are over, even one that never reported its end.
        started.clear();
        break;
      case "message_end": {
        const message = event.message;
        if (!isObject(message) || message.role !== "assistant") break;
        const thought = thinkingOf(message.content);
        if (thought) latestThinking = thought;
        const at = typeof message.timestamp === "number" ? new Date(message.timestamp) : null;
        if (at && Array.isArray(message.content)) {
          for (const part of message.content) {
            if (isObject(part) && part.type === "toolCall" && typeof part.id === "string") requestedAt.set(part.id, at);
          }
        }
        break;
      }
      case "tool_execution_start": {
        if (typeof event.toolCallId !== "string") break;
        started.set(event.toolCallId, {
          id: event.toolCallId,
          name: typeof event.toolName === "string" ? event.toolName : "tool",
          summary: summarizeArgs(event.args),
          startedAt: requestedAt.get(event.toolCallId) ?? null,
          durationMs: null,
          failed: false,
        });
        break;
      }
      case "tool_execution_end": {
        if (typeof event.toolCallId !== "string") break;
        const step = started.get(event.toolCallId);
        started.delete(event.toolCallId);
        finished.push({
          id: event.toolCallId,
          name: step?.name ?? (typeof event.toolName === "string" ? event.toolName : "tool"),
          summary: step?.summary ?? "",
          startedAt: step?.startedAt ?? requestedAt.get(event.toolCallId) ?? null,
          durationMs: resultDuration(event.result),
          failed: resultFailed(event.result),
        });
        break;
      }
      default:
        break;
    }
  }

  const running = [...started.values()];
  return {
    currentTool: running[running.length - 1] ?? null,
    latestThinking,
    recentSteps: finished.slice(-RECENT_STEPS).reverse(),
    lastEventAt,
  };
}

export async function readActivity(dir: string): Promise<RunActivity> {
  const file = runFiles.events(dir);
  let lastEventAt: Date | null = null;
  try {
    lastEventAt = (await fs.promises.stat(file)).mtime;
  } catch {
    return { currentTool: null, latestThinking: null, recentSteps: [], lastEventAt: null };
  }
  return activityFromEvents(await readTail(file, TAIL_BYTES), lastEventAt);
}
