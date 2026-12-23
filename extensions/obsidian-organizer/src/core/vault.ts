import { constants } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import { isAbsolute, join } from "node:path";

export const settingsPath = ".obsidian/plugins/obsidian-tasks-plugin/data.json";
export type Status = "TODO" | "IN_PROGRESS" | "DONE" | "CANCELLED" | "NON_TASK";
export type Settings = {
  revision: string;
  statuses: Map<string, Status>;
  ambiguous: Set<string>;
  done: boolean;
  canceled: boolean;
  unsafe: boolean;
};

export function settings(raw = "{}"): Settings {
  const revision = createHash("sha256").update(raw).digest("hex");
  const statuses = new Map<string, Status>([
    [" ", "TODO"],
    ["x", "DONE"],
    ["X", "DONE"],
    ["/", "IN_PROGRESS"],
    ["-", "CANCELLED"],
  ]);
  const ambiguous = new Set<string>();
  const fallback = {
    revision,
    statuses,
    ambiguous,
    done: true,
    canceled: true,
    unsafe: true,
  };
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data))
      return fallback;
    const config = data.statusSettings ?? {};
    const seen = new Map<string, string>();
    if (typeof config !== "object" || Array.isArray(config)) return fallback;
    for (const group of [
      config.coreStatuses ?? [],
      config.customStatuses ?? [],
    ]) {
      if (!Array.isArray(group)) return fallback;
      for (const { symbol, type, nextStatusSymbol } of group) {
        if (
          typeof symbol !== "string" ||
          [...symbol].length !== 1 ||
          !["TODO", "IN_PROGRESS", "DONE", "CANCELLED", "NON_TASK"].includes(
            type,
          )
        )
          return fallback;
        const key = `${type}:${nextStatusSymbol}`;
        if (seen.has(symbol) && seen.get(symbol) !== key) ambiguous.add(symbol);
        seen.set(symbol, key);
        statuses.set(symbol, type);
      }
    }
    if (
      [data.setDoneDate, data.setCancelledDate].some(
        (v) => v !== undefined && typeof v !== "boolean",
      )
    )
      return fallback;
    return {
      revision,
      statuses,
      ambiguous,
      done: data.setDoneDate ?? true,
      canceled: data.setCancelledDate ?? true,
      unsafe:
        data.taskFormat !== undefined && data.taskFormat !== "tasksPluginEmoji",
    };
  } catch {
    return fallback;
  }
}

export async function vaultRoot(folder: string) {
  if (!isAbsolute(folder)) throw new Error("Select an absolute vault path.");
  const root = await realpath(folder);
  if (root === "/" || !(await lstat(root)).isDirectory())
    throw new Error("Invalid vault folder.");
  return root;
}

export function notePath(path: string) {
  return (
    /\.md$/i.test(path) && !path.split("/").some((p) => !p || p.startsWith("."))
  );
}

export async function checkedPath(root: string, path: string) {
  if (!notePath(path) && path !== settingsPath)
    throw new Error("Invalid path.");
  const file = join(root, path);
  if ((await realpath(file)) !== file) throw new Error("Linked path.");
  return file;
}

export async function readSource(root: string, path: string) {
  const file = await checkedPath(root, path);
  const handle = await open(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error("Not a regular file.");
    const bytes = await handle.readFile();
    const text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(bytes);
    const version = [
      stat.dev,
      stat.ino,
      stat.ctimeMs,
      createHash("sha256").update(bytes).digest("hex"),
    ].join(":");
    return { file, text, version, stat };
  } finally {
    await handle.close();
  }
}

export async function readSettings(root: string) {
  try {
    return settings((await readSource(root, settingsPath)).text);
  } catch (error) {
    return settings(
      (error as NodeJS.ErrnoException).code === "ENOENT" ? "{}" : "invalid",
    );
  }
}

export async function scan(root: string, signal?: AbortSignal) {
  const paths: string[] = [];
  const dirs = [""];
  let skipped = 0;
  while (dirs.length) {
    signal?.throwIfAborted();
    const dir = dirs.pop()!;
    const absolute = join(root, dir);
    try {
      if ((await realpath(absolute)) !== absolute)
        throw new Error("Folder changed.");
      for (const entry of await readdir(absolute, { withFileTypes: true })) {
        if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
        const path = join(dir, entry.name);
        if (entry.isDirectory()) dirs.push(path);
        else if (entry.isFile() && notePath(path)) paths.push(path);
      }
    } catch (error) {
      if (!dir) throw error;
      skipped++;
    }
  }
  return { paths, skipped };
}
