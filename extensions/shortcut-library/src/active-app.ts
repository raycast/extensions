import { type Application, environment, getFrontmostApplication } from "@raycast/api";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { platform } from "node:os";

const runFile = promisify(execFile);
const fallbackScript = join(environment.assetsPath, "frontmost-app.js");

async function getPreviousApplication(): Promise<Application | undefined> {
  try {
    const { stdout } = await runFile("/usr/bin/osascript", ["-l", "JavaScript", fallbackScript], { timeout: 5000 });
    if (!stdout.trim()) return undefined;
    const data = JSON.parse(stdout) as { name?: string; localizedName?: string; bundleId?: string; path?: string };
    if (!data.bundleId || !data.name || !data.path) return undefined;
    return {
      name: data.name,
      localizedName: data.localizedName,
      bundleId: data.bundleId,
      path: data.path,
    };
  } catch {
    return undefined;
  }
}

export async function getActiveApplication(): Promise<Application | undefined> {
  const frontmost = await getFrontmostApplication().catch(() => undefined);
  if (platform() !== "darwin") return frontmost;
  if (!frontmost || frontmost.bundleId === "com.raycast.macos") return getPreviousApplication();
  return frontmost;
}
