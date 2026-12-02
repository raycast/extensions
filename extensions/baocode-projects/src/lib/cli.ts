import { randomUUID } from "node:crypto";
import { open as openFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { open } from "@raycast/api";
import { requestFileContents } from "./cli-protocol.ts";

const BAOCODE_BUNDLE_ID = "dev.baocode.desktop";

/** Reopen a saved remote project without invoking a shell or the `code` command. */
export async function openRemoteProject(path: string): Promise<void> {
  const contents = requestFileContents(path);
  const request = join(tmpdir(), `baocode-raycast-${randomUUID()}.baocode-cli`);
  const file = await openFile(request, "wx", 0o600);
  try {
    try {
      await file.writeFile(contents, "utf8");
    } finally {
      await file.close();
    }
    // BaoCode consumes and removes the request file once it receives it.
    await open(request, BAOCODE_BUNDLE_ID);
  } catch (error) {
    await rm(request, { force: true }).catch(() => undefined);
    throw error;
  }
}
