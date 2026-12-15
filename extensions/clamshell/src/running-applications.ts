import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Application } from "@raycast/api";

const execFileAsync = promisify(execFile);
export const CLAMSHELL_BUNDLE_IDS = [
  "com.rathonyi.clamshell",
  "com.rathonyi.clamshell-setapp",
] as const;

// Query NSWorkspace directly, including menu-bar apps. This does not launch an
// app or send it Apple Events. Only matching Clamshell identities leave the
// native query, so unrelated running applications are not returned or logged.
const runningQuery = `
ObjC.import("AppKit");
var ids = ${JSON.stringify(CLAMSHELL_BUNDLE_IDS)};
var applications = $.NSWorkspace.sharedWorkspace.runningApplications;
var result = [];
for (var i = 0; i < applications.count; i++) {
  var app = applications.objectAtIndex(i);
  var id = ObjC.unwrap(app.bundleIdentifier);
  if (ids.indexOf(id) < 0 || app.terminated) continue;
  result.push({
    name: "Clamshell",
    bundleId: id,
    path: ObjC.unwrap(app.bundleURL.path)
  });
}
JSON.stringify(result);
`;

export async function getRunningClamshellApplications(): Promise<
  Application[]
> {
  const { stdout } = await execFileAsync(
    "/usr/bin/osascript",
    ["-l", "JavaScript", "-e", runningQuery],
    { timeout: 5000, maxBuffer: 64 * 1024 },
  );
  const value: unknown = JSON.parse(stdout);
  if (
    !Array.isArray(value) ||
    value.some(
      (app) =>
        !app ||
        !CLAMSHELL_BUNDLE_IDS.includes(app.bundleId) ||
        typeof app.path !== "string" ||
        !app.path.startsWith("/") ||
        app.name !== "Clamshell",
    )
  )
    throw new Error("Invalid running application response");
  return value;
}
