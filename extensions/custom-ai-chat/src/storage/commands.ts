import { environment } from "@raycast/api";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { isRecord } from "../lib/guards";
import type { ManagedCommand, CommandsStore } from "../types";

const FILE_NAME = "commands.json";

/** Built-in instruction always sent for Translate; user prompt is appended as extra requirements. */
export const TRANSLATE_BASE_INSTRUCTION = "Translate the following text. Reply with the translation only.";

// Serialize read-modify-write within this process and write atomically so
// concurrent commands never observe a half-written file.
let writeQueue: Promise<void> = Promise.resolve();

/** First-run defaults. Commands are fixed at runtime; users edit their config. */
export const DEFAULT_COMMANDS: ManagedCommand[] = [
  {
    id: "ask-ai",
    kind: "conversation",
    title: "Ask AI",
    description: "Ask a question and continue it in its own conversation.",
    modelMode: "auto",
    defaultView: "last",
    launchMode: "last",
    promptMode: "new",
  },
  {
    id: "translate",
    kind: "panel",
    title: "AI Translate",
    description: "Translate the selected text.",
    prompt: "",
    modelMode: "auto",
    defaults: { firstLang: "English", secondLang: "" },
  },
  {
    id: "translate-in-place",
    kind: "quick",
    title: "AI Translate in Place",
    description: "Replace the selected text with its translation.",
    prompt: "",
    modelMode: "auto",
    defaults: { firstLang: "English", secondLang: "" },
  },
];

function getPath(): string {
  return path.join(environment.supportPath, FILE_NAME);
}

/** Derive the in-place Translate entry from the panel Translate config (shared config, two kinds). */
function deriveInPlace(commands: ManagedCommand[]): ManagedCommand[] {
  const translate = commands.find((c) => c.id === "translate" && c.kind === "panel");
  const inPlace = commands.find((c) => c.id === "translate-in-place" && c.kind === "quick");
  if (!translate || !inPlace || translate.kind !== "panel" || inPlace.kind !== "quick") {
    return commands;
  }
  const derived: ManagedCommand = {
    id: inPlace.id,
    kind: "quick",
    title: inPlace.title,
    description: inPlace.description,
    prompt: translate.prompt,
    defaults: translate.defaults,
    modelMode: translate.modelMode,
    modelKey: translate.modelKey,
  };
  return commands.map((c) => (c.id === "translate-in-place" ? derived : c));
}

/** Synchronous snapshot for the first paint; loadCommands revalidates in the background. */
export function loadCommandsSync(): CommandsStore {
  try {
    const raw = fsSync.readFileSync(getPath(), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !Array.isArray(parsed.commands)) {
      return { version: 1, commands: deriveInPlace(DEFAULT_COMMANDS) };
    }
    return { version: 1, commands: deriveInPlace(parseCommands(parsed.commands)) };
  } catch {
    return { version: 1, commands: deriveInPlace(DEFAULT_COMMANDS) };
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
        (item.promptMode === "new" || item.promptMode === "last")
      );
    }
    return (
      (item.kind === "panel" || item.kind === "quick") &&
      typeof item.prompt === "string" &&
      (item.modelMode === "auto" || item.modelMode === "specific")
    );
  });
  for (const fallback of DEFAULT_COMMANDS) {
    if (!commands.some((c) => c.id === fallback.id)) {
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
      return { version: 1, commands: deriveInPlace(DEFAULT_COMMANDS) };
    }
    return { version: 1, commands: deriveInPlace(parseCommands(parsed.commands)) };
  } catch {
    return { version: 1, commands: deriveInPlace(DEFAULT_COMMANDS) };
  }
}

/** Write the store atomically (temp file + rename). */
export async function saveCommands(store: CommandsStore): Promise<void> {
  const target = getPath();
  const temp = `${target}.${process.pid}.tmp`;
  await fs.mkdir(environment.supportPath, { recursive: true });
  try {
    await fs.writeFile(temp, JSON.stringify(store, null, 2), "utf8");
    await fs.rename(temp, target);
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Serialize a read-modify-write against the store within this process. */
export async function updateCommand(updated: ManagedCommand): Promise<void> {
  const task = writeQueue.then(async () => {
    const store = await loadCommands();
    const commands = store.commands.map((item) => {
      if (
        updated.id === "translate-in-place" &&
        item.id === "translate" &&
        item.kind === "panel" &&
        updated.kind === "quick"
      ) {
        // In-place shares config with panel Translate: redirect the editable values back to translate.
        return {
          ...item,
          prompt: updated.prompt,
          defaults: updated.defaults,
          modelMode: updated.modelMode,
          modelKey: updated.modelKey,
        };
      }
      return item.id === updated.id ? updated : item;
    });
    // Persist without the derived entry (it is regenerated on load).
    const persisted = commands.filter((c) => c.id !== "translate-in-place");
    await saveCommands({ version: 1, commands: persisted });
  });
  writeQueue = task.catch(() => undefined);
  await task;
}
