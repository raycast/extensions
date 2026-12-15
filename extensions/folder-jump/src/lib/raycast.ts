import { environment, getPreferenceValues, open } from "@raycast/api";
import { BuiltIndex, IndexOptions, buildIndex, expandHome, saveIndex } from "./indexer";
import { openFolderInFinder } from "./finder";
import { IGNORE_FILE, loadExcluded } from "./store";

export function prefs(): Preferences {
  return getPreferenceValues<Preferences>();
}

export const DATA_DIR = environment.supportPath;
/** Rebuild the index in the background when it is older than this. */
export const STALE_AFTER_MS = 30 * 60 * 1000;

export function indexOptions(): IndexOptions {
  const p = prefs();
  const roots = (p.searchRoots || "~")
    .split(",")
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => expandHome(r));
  return {
    roots: roots.length ? roots : [expandHome("~")],
    maxDepth: Number(p.maxDepth) || 8,
    includeHidden: p.includeHidden ?? true,
    respectGitignore: p.respectGitignore ?? false,
    useZoxide: p.useZoxide ?? true,
    ignoreFile: IGNORE_FILE,
    excluded: loadExcluded(),
  };
}

let inFlight: Promise<BuiltIndex> | undefined;

/** Rebuild and save the index. Calls made while a rebuild is running share it instead of starting another. */
export function rebuildIndex(): Promise<BuiltIndex> {
  if (!inFlight) {
    inFlight = (async () => {
      const built = await buildIndex(indexOptions());
      await saveIndex(DATA_DIR, built);
      return built;
    })().finally(() => {
      inFlight = undefined;
    });
  }
  return inFlight;
}

const WARP_IDS = ["dev.warp.Warp-Stable", "dev.warp.Warp", "dev.warp.Warp-Preview"];

export async function openInTerminal(path: string): Promise<void> {
  const app = prefs().terminalApp;
  if (app?.bundleId && WARP_IDS.includes(app.bundleId)) {
    const scheme = app.bundleId === "dev.warp.Warp-Preview" ? "warppreview" : "warp";
    await open(`${scheme}://action/new_tab?path=${encodeURIComponent(path)}`);
    return;
  }
  await open(path, app ?? "com.apple.Terminal");
}

export async function openInEditor(path: string): Promise<void> {
  await open(path, prefs().editorApp ?? "com.microsoft.VSCode");
}

export async function openInFinder(path: string): Promise<void> {
  await openFolderInFinder(path);
}
