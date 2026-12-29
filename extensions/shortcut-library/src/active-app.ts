import { type Application, getFrontmostApplication } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { platform } from "node:os";
import { FRONTMOST_APP_SCRIPT } from "./scripts/frontmost-app";

async function getPreviousApplication(): Promise<Application | undefined> {
  try {
    const stdout = await runAppleScript(FRONTMOST_APP_SCRIPT, [], { language: "JavaScript", timeout: 5000 });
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
