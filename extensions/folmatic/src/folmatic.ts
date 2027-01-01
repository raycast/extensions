import {
  Toast,
  getApplications,
  getPreferenceValues,
  open,
  showToast,
} from "@raycast/api";
import {
  existsSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { isMap, isSeq, parse, parseDocument } from "yaml";
import { FOLMATIC, openWith } from "./launchers";
import { expandTilde, tildify } from "./paths";

/*
 * Shared helpers for the Folmatic commands. They read the app's YAML settings
 * (the same files the app watches) and drive the app through folmatic:// URLs.
 */

export interface Favorite {
  name: string;
  path: string;
  group?: string;
}

export interface TabSet {
  name: string;
  left?: string[];
  tabs?: string[];
  right?: string[];
}

export interface SavedSearch {
  name: string;
  scopes?: string[];
  all?: { field: string; op?: string; value?: string; value2?: string }[];
}

export interface StateWindow {
  panes: string[][];
  activeTabs: number[];
  activePane: number;
  tabSet?: string;
}

/** `state.yaml`, written by the app. Paths are `~`-abbreviated. */
export interface AppState {
  currentFolder?: string;
  selection?: string[];
  recents?: string[];
  windows?: StateWindow[];
  /** The Collection's items (the left sidebar's tray). */
  collection?: string[];
}

export interface NewFileTemplate {
  name: string;
  filename?: string;
  executable?: boolean;
}

/** An entry with a name: a pane layout, a preset, a server, a rule. */
export interface Named {
  name: string;
}

export interface PaneLayout extends Named {
  layout?: string;
}

export interface Server extends Named {
  type?: string;
  host?: string;
  path?: string;
  user?: string;
}

export interface Rule extends Named {
  enabled?: boolean;
  folders?: string[];
}

export interface AppConfig {
  general?: { sidebarTags?: string[]; tagSearchFolder?: string };
  terminal?: { app?: string };
  newFileTemplates?: NewFileTemplate[];
  paneLayouts?: PaneLayout[];
  compressPresets?: Named[];
  extractPresets?: Named[];
}

/** Finder's color tags, in its menu order (⌃1…⌃7 in Folmatic). */
export const TAG_COLORS = [
  "Red",
  "Orange",
  "Yellow",
  "Green",
  "Blue",
  "Purple",
  "Gray",
] as const;

export const DEFAULT_CONFIG_DIR = join(homedir(), ".config", "folmatic");

/** Same lookup as the app: preference → location.yaml → ~/.config/folmatic. */
export function configDir(): string {
  const pref = getPreferenceValues<Preferences>().folmaticConfigDir?.trim();
  if (pref) return expandTilde(pref);
  const location = readYAML<{ configDirectory?: string }>(
    join(DEFAULT_CONFIG_DIR, "location.yaml"),
  );
  const custom = location?.configDirectory?.trim();
  return custom ? expandTilde(custom) : DEFAULT_CONFIG_DIR;
}

function readYAML<T>(file: string): T | undefined {
  try {
    if (!existsSync(file)) return undefined;
    return (parse(readFileSync(file, "utf8")) ?? undefined) as T | undefined;
  } catch {
    return undefined;
  }
}

function readConfig<T>(name: string): T | undefined {
  return readYAML<T>(join(configDir(), name));
}

/** Like the app, a favorite without `name` is named after its folder. */
function normalizeFavorites(list: Partial<Favorite>[] | undefined): Favorite[] {
  return (list ?? [])
    .filter((fav): fav is Partial<Favorite> & { path: string } =>
      Boolean(fav?.path),
    )
    .map((fav) => ({
      ...fav,
      name: fav.name || basename(expandTilde(fav.path)) || fav.path,
    }));
}

export const favorites = () =>
  normalizeFavorites(
    readConfig<{ favorites?: Partial<Favorite>[] }>("favorites.yaml")
      ?.favorites,
  );

export const tabSets = () =>
  readConfig<{ tabSets?: TabSet[] }>("tabsets.yaml")?.tabSets ?? [];

export const savedSearches = () =>
  readConfig<{ searches?: SavedSearch[] }>("searches.yaml")?.searches ?? [];

export const appConfig = () => readConfig<AppConfig>("config.yaml") ?? {};

/** Entries with a non-empty name; anything else in a list is left out. */
function named<T extends Named>(list: unknown): T[] {
  if (!Array.isArray(list)) return [];
  return list.filter(
    (item): item is T =>
      typeof item === "object" &&
      item !== null &&
      typeof (item as Named).name === "string" &&
      (item as Named).name.trim() !== "",
  );
}

/** The app's built-in pane layouts, used when config.yaml has no `paneLayouts`. */
const DEFAULT_PANE_LAYOUTS = [
  "Single",
  "Two Columns",
  "Two Rows",
  "Wide Left",
  "Wide Right",
  "Three Columns",
  "Three Rows",
  "Top + Two Below",
  "Two + One Below",
  "Two Left + Right",
  "Left + Two Right",
  "Grid",
  "Four Columns",
  "Four Rows",
].map((name) => ({ name }));

/** The pane layouts of the toolbar's Panes menu (config.yaml → paneLayouts). */
export function paneLayouts(): PaneLayout[] {
  const list = appConfig().paneLayouts;
  return list === undefined ? DEFAULT_PANE_LAYOUTS : named<PaneLayout>(list);
}

/** Compress With ▸ / Extract With ▸ presets (config.yaml), or the app's defaults. */
export function archivePresets(kind: "compress" | "extract"): Named[] {
  const config = appConfig();
  const list =
    kind === "compress" ? config.compressPresets : config.extractPresets;
  if (list !== undefined) return named(list);
  return (
    kind === "compress"
      ? ["Encrypted 7z (invisible names)", "Ask to Compress"]
      : ["Into a folder, then trash the archive", "Ask where to extract"]
  ).map((name) => ({ name }));
}

/** Batch Rename presets (renames.yaml → presets). */
export const renamePresets = () =>
  named(readConfig<{ presets?: unknown }>("renames.yaml")?.presets);

/** Image Converter presets (converts.yaml → presets). */
export const convertPresets = () =>
  named(readConfig<{ presets?: unknown }>("converts.yaml")?.presets);

/** Servers and cloud accounts (servers.yaml). */
export const servers = () =>
  named<Server>(readConfig<{ servers?: unknown }>("servers.yaml")?.servers);

/** Automation rules (automation.yaml), and whether they run by themselves. */
export function automation(): { rules: Rule[]; enabled: boolean } {
  const file = readConfig<{
    rules?: unknown;
    settings?: { enabled?: boolean };
  }>("automation.yaml");
  return {
    rules: named<Rule>(file?.rules),
    enabled: file?.settings?.enabled !== false,
  };
}

/** Folders with their own saved layout (layouts.yaml → folders), `~`-abbreviated. */
export function savedFolderLayouts(): string[] {
  const folders = readConfig<{ folders?: unknown }>("layouts.yaml")?.folders;
  return folders && typeof folders === "object" && !Array.isArray(folders)
    ? Object.keys(folders)
    : [];
}

export const appState = () => readConfig<AppState>("state.yaml") ?? {};

/** Folmatic's current folder as an absolute path, if the app has written one. */
export function currentFolder(): string | undefined {
  const current = appState().currentFolder;
  return current ? expandTilde(current) : undefined;
}

export function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Folmatic's download page; `ref` tells the site the visit came from Raycast. */
export const DOWNLOAD_URL = "https://folmatic.com/download/?ref=raycast";

let folmaticFound = false;

/**
 * Whether Folmatic is installed. A positive answer is kept for the rest of the
 * session; a negative one is checked again, so installing the app needs no restart.
 * If the list of apps can't be read, the link is tried anyway.
 */
export async function isFolmaticInstalled(): Promise<boolean> {
  if (folmaticFound) return true;
  try {
    const apps = await getApplications();
    folmaticFound = apps.some((app) => app.bundleId === FOLMATIC);
    return folmaticFound;
  } catch {
    return true;
  }
}

/** Says that Folmatic is missing and offers its download page. */
export async function showFolmaticMissing() {
  await showToast({
    style: Toast.Style.Failure,
    title: "Folmatic isn't installed",
    message: "Download it and try it free for 14 days.",
    primaryAction: {
      title: "Download Folmatic",
      onAction: () => open(DOWNLOAD_URL),
    },
  });
}

/**
 * The app's link key (`.link-token` in the config folder, 64 hex digits). With it,
 * the app runs commands from these links without asking first. Read on every link,
 * so a new key takes effect at once; a missing or malformed file means no key.
 */
function linkToken(): string | undefined {
  try {
    const token = readFileSync(join(configDir(), ".link-token"), "utf8").trim();
    return /^[0-9a-f]{64}$/i.test(token) ? token : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Opens `folmatic://<route>?…` in Folmatic itself (by bundle id, so the link
 * can't land in another app). Values are percent-encoded by hand because the
 * app's URL parser reads `+` literally, so URLSearchParams' `+` for spaces breaks.
 * Every link carries the link key (`auth`) when the app has written one.
 */
export async function openInFolmatic(
  route: string,
  params: Record<string, string | undefined> = {},
) {
  if (!(await isFolmaticInstalled())) return showFolmaticMissing();
  const query = Object.entries({ ...params, auth: linkToken() })
    .filter((entry): entry is [string, string] => !!entry[1])
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(value)}`,
    )
    .join("&");
  await openWith(`folmatic://${route}${query ? `?${query}` : ""}`, FOLMATIC);
}

/** Runs any app command id (Help → Command List in Folmatic). */
export const runFolmaticCommand = (
  id: string,
  args: Record<string, string | undefined> = {},
) => openInFolmatic(`command/${id}`, args);

export type OpenTarget = "front" | "tab" | "window";

/** Folders open in the chosen place; files are shown selected in their folder. */
export function showInFolmatic(path: string, target: OpenTarget = "front") {
  if (!isDirectory(path)) return openInFolmatic("reveal", { path });
  return openInFolmatic("open", {
    path,
    newTab: target === "tab" ? "1" : undefined,
    newWindow: target === "window" ? "1" : undefined,
  });
}

/** Indices of a tab in state.yaml's `windows` → `panes` → tabs. */
export interface TabPosition {
  window: number;
  pane: number;
  tab: number;
}

/** Switches to a tab already showing `path` (that exact tab if given), or opens it in a new tab. */
export const focusInFolmatic = (path: string, at?: TabPosition) =>
  openInFolmatic("focus", {
    path,
    window: at?.window.toString(),
    pane: at?.pane.toString(),
    tab: at?.tab.toString(),
  });

export const revealInFolmatic = (path: string) =>
  openInFolmatic("reveal", { path });

export type AddFavoriteResult = "added" | "duplicate-path" | "duplicate-name";

/**
 * Appends a favorite to favorites.yaml, keeping its comments and layout. The app
 * watches the file and reloads it; the previous version is kept as `.bak`, like
 * the app does when it rewrites a file.
 */
export function addFavorite(fav: Favorite): AddFavoriteResult {
  const file = join(configDir(), "favorites.yaml");
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const doc = parseDocument(text);
  if (doc.errors.length > 0) throw doc.errors[0];

  const existing = normalizeFavorites(
    (doc.toJS() as { favorites?: Partial<Favorite>[] } | null)?.favorites,
  );
  const target = expandTilde(fav.path);
  for (const other of existing) {
    if (expandTilde(other.path) === target) return "duplicate-path";
    if (other.name.toLowerCase() === fav.name.toLowerCase())
      return "duplicate-name";
  }

  const entry: Record<string, string> = {
    name: fav.name,
    path: tildify(target),
  };
  if (fav.group) entry.group = fav.group;

  const list = doc.contents && isMap(doc.contents) && doc.get("favorites");
  if (isSeq(list)) list.add(doc.createNode(entry));
  else doc.set("favorites", [entry]);

  // If favorites.yaml is a symlink (e.g. into a dotfiles repo), the file it points
  // to is replaced, so the link stays a link.
  const real = existsSync(file) ? realpathSync(file) : file;
  if (text) writeFileSync(`${file}.bak`, text);
  const tmp = `${real}.raycast-tmp`;
  writeFileSync(tmp, doc.toString());
  renameSync(tmp, real);
  return "added";
}
