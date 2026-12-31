import { environment, LocalStorage } from "@raycast/api";
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { EMPTY_RECORD, type Saved } from "./plan.ts";

export const PATCH_PATH = join(environment.supportPath, "hide-pro-commands.rayconfig");

export async function loadRecord(): Promise<Saved> {
  const raw = await LocalStorage.getItem<string>("record");
  return raw ? { ...EMPTY_RECORD, ...(JSON.parse(raw) as Partial<Saved>) } : EMPTY_RECORD;
}

export async function saveRecord(record: Saved) {
  await LocalStorage.setItem("record", JSON.stringify(record));
}

export async function rememberFolder(file: string) {
  await LocalStorage.setItem("folder", dirname(file));
}

/** The newest exports, from the folder used last time or Downloads. */
export async function latestExports(): Promise<string[]> {
  const folder = (await LocalStorage.getItem<string>("folder")) ?? join(homedir(), "Downloads");
  try {
    const names = (await readdir(folder)).filter((name) => name.endsWith(".rayconfig"));
    const files = await Promise.all(
      names.map(async (name) => ({ path: join(folder, name), time: (await stat(join(folder, name))).mtimeMs })),
    );
    return files.sort((a, b) => b.time - a.time).map((file) => file.path);
  } catch {
    return [];
  }
}
