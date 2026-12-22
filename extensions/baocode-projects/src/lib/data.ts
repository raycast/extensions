import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path/posix";
import { collectProjects, isRecord } from "./projects.ts";

function hasCode(error: unknown, code: string): boolean {
  return isRecord(error) && error.code === code;
}

function expandHome(path: string, home: string): string {
  if (path === "~") return home;
  return path.startsWith("~/") || path.startsWith("~\\") ? join(home, path.slice(2)) : path;
}

async function readObject(file: string, optional = false): Promise<Record<string, unknown>> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (hasCode(error, "ENOENT")) {
      if (optional) return {};
      throw new Error(
        `The file ${file} was not found. Check the data directory, or open a project in BaoCode and refresh.`,
      );
    }
    throw new Error(`Could not read ${file}. Check the disk, directory, and Raycast permissions, then refresh.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    /* Report unreadable JSON and non-object roots together. */
  }
  if (!isRecord(parsed))
    throw new Error(`${file} is not a valid JSON object. Check it or restore it from a backup, then refresh.`);
  return parsed;
}

export async function resolveDataDirectory(preference?: string, env = process.env, home = homedir()): Promise<string> {
  // A directory selected in Raycast is a filesystem path, not free-form text; keep any spaces.
  if (preference) return resolve(expandHome(preference, home));
  const variable = env.BAOCODE_DATA_DIR?.trim();
  if (variable) return resolve(expandHome(variable, home));

  const file = join(home, ".baocode", "config-dir.json");
  const pointer = await readObject(file, true);
  for (const key of ["dataDir", "previousDataDir"]) {
    const value = pointer[key];
    if (value != null && (typeof value !== "string" || !value.trim())) {
      throw new Error(`Check ${key} in ${file}, or select a data directory in the extension settings.`);
    }
  }
  if (typeof pointer.dataDir === "string") {
    const path = expandHome(pointer.dataDir.trim(), home);
    if (!isAbsolute(path)) throw new Error(`The dataDir in ${file} must be absolute or start with ~/.`);
    return resolve(path);
  }
  return join(home, "Library", "Application Support", "baocode");
}

export async function loadProjects(preference?: string) {
  const directory = await resolveDataDirectory(preference);
  const state = await readObject(join(directory, "state", "state.json"));
  return collectProjects(state, directory);
}

export async function checkDirectory(path: string): Promise<void> {
  let isDirectory: boolean;
  try {
    isDirectory = (await stat(path)).isDirectory();
  } catch (error) {
    if (!hasCode(error, "ENOENT") && !hasCode(error, "ENOTDIR")) {
      throw new Error(`Could not access ${path}. Check the disk and Raycast permissions.`);
    }
    isDirectory = false;
  }
  if (!isDirectory)
    throw new Error(`Folder not found: ${path}. Reconnect the disk, or open the moved folder in BaoCode and refresh.`);
}
