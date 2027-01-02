import { executeSQL } from "@raycast/utils";
import { stat } from "fs/promises";
import { pathToFileURL } from "url";

const MAX_ATTEMPTS = 5;

/** Reads a database that an open browser keeps locked. If the browser writes meanwhile, a repeated read is more exact. */
export async function queryInPlace<Row>(databasePath: string, query: string, attempt = 1): Promise<Row[]> {
  const url = pathToFileURL(databasePath);
  url.searchParams.set("immutable", "1");
  const getWriteTime = async () => (await stat(databasePath)).mtimeMs;

  const writeTime = await getWriteTime();
  // executeSQL checks that the file exists: a URL object passes, a "file:...?immutable=1" string does not.
  const rows = executeSQL<Row>(url as unknown as string, query);
  await rows.catch(() => undefined);
  const isUpToDate = (await getWriteTime()) === writeTime;
  return isUpToDate || attempt === MAX_ATTEMPTS ? rows : queryInPlace(databasePath, query, attempt + 1);
}
