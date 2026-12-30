import { readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type Bot = {
  id: string;
  name: string;
  /** The agent that runs the bot: claude, antigravity, grok… */
  harness: string;
  specialty: string;
  paused: boolean;
  /** Absolute path of the bot's folder, or null when its bot.json is missing or unreadable. */
  folder: string | null;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};

const asString = (value: unknown): string =>
  typeof value === "string" ? value : "";

/**
 * Turns the result of `orca bot list` into bots. `folders` maps a bot id to
 * its folder (see readBotFolders); an id it does not know leaves `folder` null.
 */
export function parseBotList(
  result: unknown,
  folders: Map<string, string>,
): Bot[] {
  const rawBots = asRecord(result).bots;
  if (!Array.isArray(rawBots)) return [];

  const bots: Bot[] = [];
  for (const raw of rawBots) {
    const record = asRecord(raw);
    const id = asString(record.id);
    // Without an id the bot can be neither asked nor matched to its folder.
    if (!id) continue;
    bots.push({
      id,
      name: asString(record.name) || id,
      harness: asString(record.agent),
      specialty: asString(record.specialty),
      paused: record.paused === true,
      folder: folders.get(id) ?? null,
    });
  }
  return bots;
}

/**
 * Reads the bot.json of every folder in `botsDir` and maps `bot.json.id` to
 * the folder. A folder with no bot.json, invalid JSON or an id that is not
 * text is skipped without a word: that bot stays in the list, minus its folder.
 */
export function readBotFolders(
  botsDir: string = join(homedir(), ".orca/bots"),
): Map<string, string> {
  const folders = new Map<string, string>();

  let names: string[];
  try {
    names = readdirSync(botsDir);
  } catch {
    return folders;
  }

  for (const name of names) {
    const folder = join(botsDir, name);
    try {
      const id = asRecord(
        JSON.parse(readFileSync(join(folder, "bot.json"), "utf8")),
      ).id;
      if (typeof id === "string" && id) folders.set(id, folder);
    } catch {
      // No bot.json, or one that cannot be read: on to the next folder.
    }
  }
  return folders;
}

/**
 * Reads the bot of one folder — the Default Bot preference — from its bot.json,
 * without going through the CLI. Null when bot.json is missing, unreadable or
 * has no `id` or `agent`: that folder is not a bot that can be asked.
 * `paused` is always false because bot.json does not carry it; Orca refuses
 * the prompt itself if the bot is paused.
 */
export function readBotFromFolder(folder: string): Bot | null {
  const expanded = folder.startsWith("~/")
    ? join(homedir(), folder.slice(2))
    : folder;
  const normalized = expanded.replace(/\/+$/, "");
  try {
    const record = asRecord(
      JSON.parse(readFileSync(join(normalized, "bot.json"), "utf8")),
    );
    const id = asString(record.id);
    const harness = asString(record.agent);
    if (!id || !harness) return null;
    return {
      id,
      name: asString(record.name) || id,
      harness,
      specialty: "",
      paused: false,
      folder: normalized,
    };
  } catch {
    return null;
  }
}

/** The default bot first, then the last one used, then running before paused, then by name. */
export function sortBots(
  bots: Bot[],
  lastUsedId?: string,
  defaultId?: string,
): Bot[] {
  const rank = (bot: Bot): number =>
    bot.id === defaultId ? -1 : bot.id === lastUsedId ? 0 : bot.paused ? 2 : 1;
  return [...bots].sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "en"),
  );
}

/**
 * Asks a bot something in its own folder, as a chat. No `--focus`: Orca stays
 * where it is. A bot whose folder is unknown is refused rather than launched
 * in a guessed path.
 */
export function botLaunchArgs(bot: Bot, prompt: string): string[] {
  if (bot.folder === null) {
    throw new Error(
      `Bot folder not found for ${bot.name}: cannot launch without risking a wrong path.`,
    );
  }
  return [
    "agent",
    "launch",
    "--agent",
    bot.harness,
    "--worktree",
    `path:${bot.folder}`,
    "--surface",
    "chat",
    // One `--prompt=<value>` argument: Orca's parser would take a prompt that
    // starts with `--` for another flag and fail on it as unknown.
    `--prompt=${prompt}`,
    "--json",
  ];
}

/**
 * `outcome.sessionId` from `orca agent launch`. Null when it is missing: the
 * prompt went out, but into a terminal, so there is no chat to read back.
 */
export function extractSessionId(result: unknown): string | null {
  const sessionId = asRecord(asRecord(result).outcome).sessionId;
  return typeof sessionId === "string" && sessionId !== "" ? sessionId : null;
}
