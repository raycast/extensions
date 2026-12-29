import type { Application } from "@raycast/api";
import type { Shortcut } from "./types";

function normalizeName(value: string): string {
  return value.trim().toLowerCase();
}

export function appNameCandidates(app: Application): string[] {
  return [...new Set([app.name, app.localizedName].filter((name): name is string => Boolean(name?.trim())))].map(
    normalizeName
  );
}

export function isShortcutForApp(
  shortcut: Pick<Shortcut, "app" | "appBundleId" | "category">,
  app?: Application
): boolean {
  if (!app) return false;
  if (shortcut.appBundleId) {
    return Boolean(app.bundleId) && shortcut.appBundleId === app.bundleId;
  }
  const names = appNameCandidates(app);
  if (shortcut.app) return names.includes(normalizeName(shortcut.app));
  return Boolean(shortcut.category) && names.includes(normalizeName(shortcut.category!));
}

export function resolveShortcutApp(
  shortcut: Pick<Shortcut, "app" | "appBundleId" | "category">,
  apps: Application[]
): Application | undefined {
  if (shortcut.appBundleId) {
    const byBundle = apps.find((app) => app.bundleId === shortcut.appBundleId);
    if (byBundle) return byBundle;
  }
  const names = [shortcut.app ?? (!shortcut.appBundleId ? shortcut.category : undefined)]
    .filter((name): name is string => Boolean(name?.trim()))
    .map(normalizeName);
  if (names.length === 0) return undefined;
  return apps.find((app) => appNameCandidates(app).some((name) => names.includes(name)));
}

export function shortcutAppLabel(
  shortcut: Pick<Shortcut, "app" | "appBundleId" | "category">,
  app?: Application
): string | undefined {
  if (shortcut.app) return shortcut.app;
  if (shortcut.appBundleId && app) return app.localizedName ?? app.name;
  return app?.name;
}
