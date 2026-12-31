// Match KommandDeepLink and SystemAppExclusions in the macOS app.
const KOMMAND_BUNDLE_IDENTIFIER = "com.curiouscode.kommand";
const excludedApps = new Set([
  KOMMAND_BUNDLE_IDENTIFIER,
  "com.curiouscode.kommand.evaluation",
  "com.apple.loginwindow",
  "com.apple.SecurityAgent",
  "com.apple.screencaptureui",
  "com.apple.notificationcenterui",
  "com.apple.dock",
  "com.apple.dock.extra",
  "com.apple.dock.external.extra.arm64",
  "com.apple.AccessibilityUIServer",
  "com.apple.storeuid",
  "com.apple.ViewBridgeAuxiliary",
  "com.apple.Spotlight",
  "com.apple.controlcenter",
  "com.apple.sidecar",
  "com.apple.systemuiserver",
  "com.apple.WindowManager",
  "com.apple.coreservices.uiagent",
  "com.apple.AirPlayUIAgent",
  "com.apple.ScreenSaver.Engine",
  "com.apple.PAH-Container",
]);

export type EditorTarget =
  | { kind: "app"; bundleId?: string }
  | { kind: "global" };

export function editorURL(target: EditorTarget): string | undefined {
  if (target.kind === "global") return "kommand://add-global-shortcut";
  const { bundleId } = target;
  if (
    !bundleId ||
    bundleId.length > 255 ||
    !/^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(bundleId) ||
    excludedApps.has(bundleId)
  )
    return;
  return `kommand://add-shortcut?bundleId=${bundleId}`;
}

export function supportsEditor(version: string): boolean {
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(version)) return false;
  const [major, minor] = version.split(".").map(Number);
  return major > 2 || (major === 2 && minor >= 2);
}

// Debug and Store builds can have the same identifier. Prefer the standard
// install and retain support for users who move or rename the app.
export function installedKommand(apps: { bundleId?: string; path: string }[]) {
  const paths = apps
    .filter((app) => app.bundleId === KOMMAND_BUNDLE_IDENTIFIER)
    .map((app) => app.path)
    .filter((path) => !path.includes("/Build/Products/CI/"));
  return paths.find((path) => path.startsWith("/Applications/")) ?? paths[0];
}
