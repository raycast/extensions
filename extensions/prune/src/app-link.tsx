import { Action, Icon, Toast, getPreferenceValues, openExtensionPreferences, showToast } from "@raycast/api";
import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import { useEffect, useState } from "react";

const run = promisify(execFile);
const appLinkRoutes = [
  "space",
  "large-files",
  "projects",
  "build-artifacts",
  "xcode",
  "docker",
  "packages",
  "system-data",
  "apps",
  "duplicates",
  "history",
  "security",
  "login-items",
  "maintenance",
  "dev-servers",
  "rules",
  "exclusions",
  "permissions",
  "menu-bar",
  "quick-tools",
] as const;
export type AppRoute = (typeof appLinkRoutes)[number];

async function compatibleAppPath() {
  const { pruneAppPath } = getPreferenceValues<{ pruneAppPath?: string }>();
  const custom = pruneAppPath?.trim();
  if (custom && !isAbsolute(custom)) throw new Error("Set Prune App Path to an absolute .app path.");
  for (const path of custom ? [custom] : ["/Applications/Prune.app", join(homedir(), "Applications/Prune.app")]) {
    const plist = join(path, "Contents", "Info.plist");
    try {
      await access(plist);
      const { stdout } = await run("/usr/libexec/PlistBuddy", ["-c", "Print :PruneRaycastRoutingVersion", plist]);
      if (Number(stdout.trim()) < 1 || !Number.isInteger(Number(stdout.trim()))) continue;
    } catch {
      continue;
    }
    return path;
  }
  throw new Error("This action needs a Prune.app build with Raycast navigation. Install it or set Prune App Path.");
}

export function usePruneAppAvailable() {
  const [available, setAvailable] = useState<boolean>();
  useEffect(() => {
    let mounted = true;
    void compatibleAppPath().then(
      () => {
        if (mounted) setAvailable(true);
      },
      () => {
        if (mounted) setAvailable(false);
      },
    );
    return () => {
      mounted = false;
    };
  }, []);
  return available;
}

export function OpenPruneScreen({ route, title = "Open in Prune" }: { route: AppRoute; title?: string }) {
  return (
    <Action
      title={title}
      icon={Icon.AppWindow}
      onAction={async () => {
        try {
          const path = await compatibleAppPath();
          await run("/usr/bin/open", ["-a", path, "prune://open/" + route]);
        } catch (err) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Could Not Open Prune",
            message: (err as Error).message,
            primaryAction: { title: "Configure Prune App Path", onAction: openExtensionPreferences },
          });
        }
      }}
    />
  );
}
