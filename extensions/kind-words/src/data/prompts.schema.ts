import { PROMPT_KINDS, type Prompt, type PromptKind } from "../types";
import raw from "./prompts.json";

function isKind(value: unknown): value is PromptKind {
  return typeof value === "string" && (PROMPT_KINDS as readonly string[]).includes(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function validate(entries: unknown): Prompt[] {
  if (!Array.isArray(entries)) {
    throw new Error("prompts.json: expected an array");
  }
  const seen = new Set<string>();
  const out: Prompt[] = [];
  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null) {
      throw new Error("prompts.json: entry is not an object");
    }
    const e = entry as Record<string, unknown>;
    if (typeof e.id !== "string" || e.id.length === 0) {
      throw new Error(`prompts.json: invalid id: ${JSON.stringify(entry)}`);
    }
    if (!isKind(e.kind)) {
      throw new Error(`prompts.json: invalid kind for id ${e.id}: ${String(e.kind)}`);
    }
    if (!isNonEmptyString(e.text)) {
      throw new Error(`prompts.json: invalid text for id ${e.id}`);
    }
    if (!isNonEmptyString(e.context)) {
      throw new Error(`prompts.json: invalid context for id ${e.id}`);
    }
    if (!Array.isArray(e.examples) || e.examples.length > 3 || !e.examples.every(isNonEmptyString)) {
      throw new Error(`prompts.json: invalid examples for id ${e.id}`);
    }
    if (seen.has(e.id)) {
      throw new Error(`prompts.json: duplicate id ${e.id}`);
    }
    seen.add(e.id);
    out.push({ id: e.id, kind: e.kind, text: e.text, context: e.context, examples: e.examples });
  }
  return out;
}

export const prompts: readonly Prompt[] = validate(raw);
