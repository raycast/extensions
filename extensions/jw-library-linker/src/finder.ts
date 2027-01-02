import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);
export function finder(params: URLSearchParams) {
  return "https://www.jw.org/finder?" + params.toString();
}

export async function findApplication(roots = ["/Applications", join(homedir(), "Applications")]) {
  for (const root of roots) {
    const app = join(root, "JW Library.app");
    try {
      const { stdout } = await execute("/usr/bin/plutil", [
        "-convert",
        "json",
        "-o",
        "-",
        join(app, "Contents", "Info.plist"),
      ]);
      const info = JSON.parse(stdout);
      if (info.CFBundleIdentifier === "org.jw.jwlibrary" && info.CFBundleExecutable === "jw-library") return app;
    } catch {
      continue;
    }
  }
  throw new Error("Install the current JW Library in Applications.");
}

export async function openFinder(url: string) {
  // Select the verified bundle path even when macOS has another copy registered.
  await execute("/usr/bin/open", ["-a", await findApplication(), url]);
}
