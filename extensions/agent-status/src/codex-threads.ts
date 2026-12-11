import { executeSQL } from "@raycast/utils";
import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
const databasePattern = /^state_(\d+)\.sqlite$/;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function isSavedCodexThread(
  id: string,
): Promise<boolean | undefined> {
  if (!uuid.test(id)) return false;
  const root = process.env.CODEX_HOME || join(homedir(), ".codex");
  try {
    const names = await readdir(root);
    const database = names
      .flatMap((name) => {
        const version = databasePattern.exec(name);
        return version ? [{ name, version: Number(version[1]) }] : [];
      })
      .sort((a, b) => b.version - a.version)[0];
    if (!database) return undefined;

    const [row] = await executeSQL<{ found: number }>(
      join(root, database.name),
      `SELECT EXISTS(SELECT 1 FROM threads WHERE id = '${id}') AS found`,
    );
    if (row?.found === 1) return true;
    if (row?.found !== 0) return undefined;

    // A rollout can be listed before the state database has indexed it.
    const index = await readFile(
      join(root, "session_index.jsonl"),
      "utf8",
    ).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return "";
      throw error;
    });
    return new RegExp(`"id"\\s*:\\s*"${id}"`, "i").test(index);
  } catch {
    // A missing or unfamiliar store should leave the normal deep link available.
    return undefined;
  }
}
