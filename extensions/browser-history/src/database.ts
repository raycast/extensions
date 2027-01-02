import { executeSQL } from "@raycast/utils";
import { stat } from "fs/promises";
import { pathToFileURL } from "url";

const MAX_ATTEMPTS = 5;

/** Reads a database that an open browser keeps locked, and reads it again if the browser wrote to it meanwhile. */
export async function queryInPlace<Row>(databasePath: string, query: string): Promise<Row[]> {
  const url = pathToFileURL(databasePath);
  url.searchParams.set("immutable", "1");
  const getWriteTime = async () => (await stat(databasePath)).mtimeMs;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const writeTime = await getWriteTime();
    // executeSQL checks that the file exists: a URL object passes, a "file:...?immutable=1" string does not.
    const rows = executeSQL<Row>(url as unknown as string, query);
    await rows.catch(() => undefined);
    if ((await getWriteTime()) === writeTime) return rows;
  }
  throw new Error("The browser keeps writing to its database. Try again in a moment.");
}
