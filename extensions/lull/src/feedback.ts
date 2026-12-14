import { getFrontmostApplication, open, showHUD, showToast, Toast } from "@raycast/api";
import { Command, downloadURL, lull, LullNotInstalledError, modeName, Status } from "./lull";
import type { Run } from "./status";

export async function showFailure(error: unknown) {
  const missing = error instanceof LullNotInstalledError;
  await showToast({
    style: Toast.Style.Failure,
    title: missing ? "Lull isn’t installed" : "Couldn’t control Lull",
    message: error instanceof Error ? error.message : String(error),
    primaryAction: missing ? { title: "Open Download Page", onAction: () => open(downloadURL) } : undefined,
  });
}

function isTarget(bundleId?: string, name?: string) {
  return bundleId ? bundleId !== "com.raycast.macos" : !!name && name !== "Raycast";
}

export async function toggleFrontApp(run: Run, status?: Status) {
  const app = await getFrontmostApplication().catch(() => undefined);
  let name = app?.name;
  let bundleId = app?.bundleId;
  if (!isTarget(bundleId, name)) {
    status ??= await lull("status");
    name = status.frontApp;
    bundleId = status.frontBundleID;
  }
  const target = bundleId ?? name;
  if (!target || !isTarget(bundleId, name)) throw new Error("Bring an app to the front and try again.");

  // Lull resolves names to bundle IDs, so only a name-only target needs a baseline.
  const before = bundleId ? [] : (status ?? (await lull("status"))).ignored;
  const updated = await run("ignore", "toggle", target);
  if (!updated) return;
  const added = bundleId ? updated.ignored.includes(bundleId) : updated.ignored.some((id) => !before.includes(id));
  if (!bundleId && !added && !before.some((id) => !updated.ignored.includes(id))) {
    throw new Error("Couldn’t confirm the change. Refresh Ignored Apps and try again.");
  }
  return added ? `Added ${name ?? target} to Ignored Apps` : `Removed ${name ?? target} from Ignored Apps`;
}

export async function quickCommand(...args: Command) {
  try {
    const status = await lull(...args);
    await showHUD(summary(args[0], status));
  } catch (error) {
    await showFailure(error);
  }
}

function summary(command: Command[0], status: Status) {
  if (command === "peek") return status.peeking ? "Peek On" : "Peek Off";
  const mode = modeName(status.mode);
  if (command === "mode") return `${mode} Mode`;
  return `Lull ${status.enabled ? "On" : "Off"} · ${mode}`;
}
