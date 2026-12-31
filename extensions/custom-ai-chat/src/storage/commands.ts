import { environment } from "@raycast/api";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { isConversationRetention } from "../lib/conversation";
import { isRecord } from "../lib/guards";
import { writeJsonAtomic } from "./atomic";
import type { ManagedCommand, CommandsStore } from "../types";

const FILE_NAME = "commands.json";

/** Built-in instruction always sent for Translate; user prompt is appended as extra requirements. */
export const TRANSLATE_BASE_INSTRUCTION = "Translate the following text. Reply with the translation only.";

/** Panel/in-place pairs that share one configuration (the quick entry is derived on load). */
export const SHARED_CONFIG_PAIRS: ReadonlyArray<{ panel: string; quick: string }> = [
  { panel: "translate", quick: "translate-in-place" },
  { panel: "rewrite", quick: "rewrite-in-place" },
  { panel: "fix-writing", quick: "fix-writing-in-place" },
];

/** Return the panel command id whose config a quick command shares, if any. */
export function getSharedPanelId(id: string): string | undefined {
  return SHARED_CONFIG_PAIRS.find((pair) => pair.quick === id)?.panel;
}

/** Return the title of the paired command sharing this command's config, if any. */
export function getSharedCounterpartTitle(id: string): string | undefined {
  const pair = SHARED_CONFIG_PAIRS.find((p) => p.panel === id || p.quick === id);
  if (!pair) return undefined;
  const otherId = pair.panel === id ? pair.quick : pair.panel;
  return DEFAULT_COMMANDS.find((c) => c.id === otherId)?.title;
}

// Serialize read-modify-write within this process and write atomically so
// concurrent commands never observe a half-written file.
let writeQueue: Promise<void> = Promise.resolve();

/** First-run defaults. Commands are fixed at runtime; users edit their config. */
export const DEFAULT_COMMANDS: ManagedCommand[] = [
  {
    id: "ask-ai",
    kind: "conversation",
    title: "Ask AI",
    description:
      "Ask a question in Raycast, or pass one with the optional argument to send it right away. Enable Include Selected Text when editing this command to also attach the current selection to argument questions.",
    modelMode: "auto",
    defaultView: "last",
    launchMode: "last",
    promptMode: "new",
    retention: "never",
  },
  {
    id: "summarize",
    kind: "panel",
    title: "AI Summarize",
    description:
      "Select text in any app and run this command to summarize it. Customize the prompt or model when editing this command; use Copy, Replace Selected Text, or Regenerate on the result.",
    prompt: "Summarize the following text concisely.",
    modelMode: "auto",
  },
  {
    id: "explain",
    kind: "panel",
    title: "AI Explain",
    description:
      "Select text in any app and run this command to explain it. Customize the prompt or model when editing this command; use Copy, Replace Selected Text, or Regenerate on the result.",
    prompt: "Explain the following text in simple terms.",
    modelMode: "auto",
  },
  {
    id: "translate",
    kind: "panel",
    title: "AI Translate",
    description:
      "Select text and run this command to translate it. Set the languages or add extra requirements when editing this command, or pass a target language as an argument for one run.",
    prompt: "",
    modelMode: "auto",
    defaults: { firstLang: "English", secondLang: "" },
  },
  {
    id: "translate-in-place",
    kind: "quick",
    title: "AI Translate in Place",
    description:
      "Select text and run this command to replace it with its translation directly. Shares languages, prompt, and model with AI Translate; cancelled if the selection or app changes.",
    prompt: "",
    modelMode: "auto",
    defaults: { firstLang: "English", secondLang: "" },
  },
  {
    id: "rewrite",
    kind: "panel",
    title: "AI Rewrite",
    description:
      "Select text and run this command to rewrite it for clarity while keeping its meaning. Customize the prompt or model when editing this command; shares settings with AI Rewrite in Place.",
    prompt:
      "Rewrite the following text to improve clarity and flow while preserving its meaning. Return only the rewritten text.",
    modelMode: "auto",
  },
  {
    id: "rewrite-in-place",
    kind: "quick",
    title: "AI Rewrite in Place",
    description:
      "Select text and run this command to replace it with a rewritten version directly. Shares settings with AI Rewrite; cancelled if the selection or app changes.",
    prompt: "",
    modelMode: "auto",
  },
  {
    id: "fix-writing",
    kind: "panel",
    title: "AI Fix Writing",
    description:
      "Select text and run this command to correct spelling, grammar, and punctuation. Customize the prompt or model when editing this command; shares settings with AI Fix Writing in Place.",
    prompt:
      "Fix spelling, grammar, and punctuation in the following text while preserving its meaning. Return only the corrected text.",
    modelMode: "auto",
  },
  {
    id: "fix-writing-in-place",
    kind: "quick",
    title: "AI Fix Writing in Place",
    description:
      "Select text and run this command to replace it with the corrected version directly. Shares settings with AI Fix Writing; cancelled if the selection or app changes.",
    prompt: "",
    modelMode: "auto",
  },
];

function getPath(): string {
  return path.join(environment.supportPath, FILE_NAME);
}

/** Derive each paired in-place entry from its panel config (shared config, two kinds). */
function deriveSharedCommands(commands: ManagedCommand[]): ManagedCommand[] {
  let result = commands;
  for (const { panel, quick } of SHARED_CONFIG_PAIRS) {
    const panelCommand = result.find((c) => c.id === panel && c.kind === "panel");
    const quickCommand = result.find((c) => c.id === quick && c.kind === "quick");
    if (!panelCommand || !quickCommand || panelCommand.kind !== "panel" || quickCommand.kind !== "quick") {
      continue;
    }
    const derived: ManagedCommand = {
      id: quickCommand.id,
      kind: "quick",
      title: quickCommand.title,
      description: quickCommand.description,
      prompt: panelCommand.prompt,
      defaults: panelCommand.defaults,
      modelMode: panelCommand.modelMode,
      modelKey: panelCommand.modelKey,
    };
    result = result.map((c) => (c.id === quick ? derived : c));
  }
  return result;
}

/** Synchronous snapshot for the first paint; loadCommands revalidates in the background. */
export function loadCommandsSync(): CommandsStore {
  try {
    const raw = fsSync.readFileSync(getPath(), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !Array.isArray(parsed.commands)) {
      return { version: 1, commands: deriveSharedCommands(DEFAULT_COMMANDS) };
    }
    return { version: 1, commands: deriveSharedCommands(parseCommands(parsed.commands)) };
  } catch {
    return { version: 1, commands: deriveSharedCommands(DEFAULT_COMMANDS) };
  }
}

function parseCommands(items: unknown[]): ManagedCommand[] {
  const commands = items.filter((item): item is ManagedCommand => {
    if (!isRecord(item)) return false;
    if (typeof item.id !== "string" || typeof item.title !== "string") return false;
    if (item.kind === "conversation") {
      return (
        (item.defaultView === "list" || item.defaultView === "detail" || item.defaultView === "last") &&
        (item.launchMode === "last" || item.launchMode === "new") &&
        (item.promptMode === "new" || item.promptMode === "last") &&
        (item.retention === undefined || isConversationRetention(item.retention))
      );
    }
    return (
      (item.kind === "panel" || item.kind === "quick") &&
      typeof item.prompt === "string" &&
      (item.modelMode === "auto" || item.modelMode === "specific")
    );
  });
  for (const fallback of DEFAULT_COMMANDS) {
    const existing = commands.find((c) => c.id === fallback.id);
    if (existing) {
      // Description is read-only built-in copy; keep it in sync with the shipped defaults.
      existing.description = fallback.description;
    } else {
      commands.push(fallback);
    }
  }
  return commands;
}

/** Read the store; missing/corrupt file falls back to first-run defaults. */
export async function loadCommands(): Promise<CommandsStore> {
  try {
    const raw = await fs.readFile(getPath(), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !Array.isArray(parsed.commands)) {
      return { version: 1, commands: deriveSharedCommands(DEFAULT_COMMANDS) };
    }
    return { version: 1, commands: deriveSharedCommands(parseCommands(parsed.commands)) };
  } catch {
    return { version: 1, commands: deriveSharedCommands(DEFAULT_COMMANDS) };
  }
}

/** Write the store atomically (temp file + rename). */
export async function saveCommands(store: CommandsStore): Promise<void> {
  await writeJsonAtomic(getPath(), store);
}

/** Serialize a read-modify-write against the store within this process. */
export async function updateCommand(updated: ManagedCommand): Promise<void> {
  const task = writeQueue.then(async () => {
    const store = await loadCommands();
    const sharedQuick = updated.kind === "quick" ? updated : undefined;
    const sharedPanelId = sharedQuick ? getSharedPanelId(sharedQuick.id) : undefined;
    const commands = store.commands.map((item) => {
      if (sharedQuick && sharedPanelId && item.id === sharedPanelId && item.kind === "panel") {
        // This in-place command shares config with its panel counterpart: redirect edits back to the panel entry.
        return {
          ...item,
          prompt: sharedQuick.prompt,
          defaults: sharedQuick.defaults,
          modelMode: sharedQuick.modelMode,
          modelKey: sharedQuick.modelKey,
        };
      }
      return item.id === updated.id ? updated : item;
    });
    // Persist without derived entries (they are regenerated on load).
    const derivedIds = new Set(SHARED_CONFIG_PAIRS.map((pair) => pair.quick));
    const persisted = commands.filter((c) => !derivedIds.has(c.id));
    await saveCommands({ version: 1, commands: persisted });
  });
  writeQueue = task.catch(() => undefined);
  await task;
}
