import { executeSQL } from "@raycast/utils";
import { copyFile, mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

/** An open browser locks its databases; given the original, executeSQL would leave its own copy behind. */
export async function querySnapshot<Row>(databasePath: string, query: string): Promise<Row[]> {
  const directory = await mkdtemp(join(tmpdir(), "browser-history-"));
  try {
    const snapshot = join(directory, "snapshot.db");
    await copyFile(databasePath, snapshot);
    return await executeSQL<Row>(snapshot, query);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
