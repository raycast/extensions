import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { open as openFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { getApplications, open, type Application } from "@raycast/api";
import { MINIMUM_SSH_VERSION, requestFileContents, supportsSshProjects } from "./cli-protocol.ts";

const BAOCODE_BUNDLE_ID = "dev.baocode.desktop";
const execFileAsync = promisify(execFile);

/** The installed BaoCode, if it can reopen SSH projects; otherwise explains what to do. */
async function findSshCapableBaoCode(): Promise<Application> {
  const app = (await getApplications()).find((candidate) => candidate.bundleId === BAOCODE_BUNDLE_ID);
  if (!app) throw new Error("Install BaoCode to open SSH projects.");

  let version: string;
  try {
    // No shell is involved: plutil receives the path as a separate argument.
    const { stdout } = await execFileAsync("/usr/bin/plutil", [
      "-extract",
      "CFBundleShortVersionString",
      "raw",
      "-o",
      "-",
      join(app.path, "Contents", "Info.plist"),
    ]);
    version = stdout.trim();
  } catch {
    throw new Error(`Could not read the installed BaoCode version. Install BaoCode ${MINIMUM_SSH_VERSION} or later.`);
  }

  if (!supportsSshProjects(version)) {
    throw new Error(
      `BaoCode ${version || "(unknown version)"} cannot open SSH projects. Update to ${MINIMUM_SSH_VERSION} or later.`,
    );
  }
  return app;
}

/** Reopen a saved remote project without invoking a shell or the `code` command. */
export async function openRemoteProject(path: string): Promise<void> {
  const contents = requestFileContents(path);
  // Older BaoCode builds would silently open a wrong local folder, so check before handing off.
  const app = await findSshCapableBaoCode();
  const request = join(tmpdir(), `baocode-raycast-${randomUUID()}.baocode-cli`);
  const file = await openFile(request, "wx", 0o600);
  try {
    try {
      await file.writeFile(contents, "utf8");
    } finally {
      await file.close();
    }
    // BaoCode consumes and removes the request file once it receives it.
    await open(request, app);
  } catch (error) {
    await rm(request, { force: true }).catch(() => undefined);
    throw error;
  }
}
