// Everything the commands share: where state.json lives, how to read it, how to call the linkerbell:// API.
// Only LinkerBell's public interfaces are used (URL scheme, state file and AppleScript commands), nothing private.
// External processes only via execFile with an argument list; API data reaches scripts as arguments, never as text.
import { Clipboard, getFrontmostApplication, getSelectedText, Icon, Image, open, showToast, Toast } from "@raycast/api";
import { execFile, execFileSync, type ExecFileException } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

/** Written by LinkerBell on launch and whenever profiles, settings or open windows change. */
export const STATE_PATH = join(homedir(), "Library", "Application Support", "LinkerBell", "state.json");
export const WEBSITE = "https://www.linkerbell.app";
export const AUTOMATION_SETTINGS = "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation";

export interface Profile {
  id: string;
  name: string;
  email?: string;
  avatar?: string;
  visible: boolean;
  browser: string; // bundle id
  privateWindow?: boolean;
}

export interface Browser {
  id: string;
  name: string;
  path: string;
  visible: boolean;
  privateWindow?: boolean;
}

export interface BrowserWindow {
  id: number;
  key: string; // for linkerbell://focus?window=
  browser: string;
  title?: string; // only from `list windows` (state.json leaves tab titles out)
  tabs: number;
  incognito: boolean;
  profileName?: string;
}

export interface State {
  profiles: Profile[];
  browsers: Browser[];
  windows: BrowserWindow[];
}

const APP_PATHS = [join(homedir(), "Applications", "LinkerBell.app"), "/Applications/LinkerBell.app"];

export function isInstalled(): boolean {
  return APP_PATHS.some((p) => existsSync(p)) || existsSync(STATE_PATH);
}

/** For no-view commands: true when LinkerBell is installed, else a toast with a download link. */
export async function ensureInstalled(): Promise<boolean> {
  if (isInstalled()) return true;
  await showToast({
    style: Toast.Style.Failure,
    title: "LinkerBell isn't installed",
    primaryAction: { title: "Get LinkerBell", onAction: () => open(WEBSITE) },
  });
  return false;
}

/** The state file, read once per command (call it from a `useState` initializer, not on every render). */
export function readState(): State | undefined {
  try {
    return JSON.parse(readFileSync(STATE_PATH, "utf8")) as State;
  } catch {
    return undefined;
  }
}

/** A URL of the API, e.g. `apiURL("open", { url, profile: "Profile 1" })`. */
export function apiURL(verb: string, params: Record<string, string | undefined> = {}): string {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) query.set(k, v);
  const q = query.toString();
  return `linkerbell://${verb}${q ? `?${q.replaceAll("+", "%20")}` : ""}`;
}

export async function callApi(verb: string, params: Record<string, string | undefined> = {}): Promise<void> {
  await open(apiURL(verb, params));
}

/** File extensions that make a bare "name.ext" a file name, not a domain (a file selected in Finder is read as
 * selected text). A few are real top-level domains too (.zip, .mov, .md; .app is left out on purpose); with https:// such links still work. */
const FILE_EXTENSIONS = new Set(
  (
    "png jpg jpeg gif heic webp tif tiff bmp svg psd sketch fig pdf txt md rtf csv json xml yaml yml log " +
    "doc docx xls xlsx ppt pptx pages numbers key odt zip dmg pkg tar gz tgz rar 7z iso mov mp4 m4v avi " +
    "mkv mp3 m4a wav aac flac swift ts tsx js jsx mjs py rb go rs c h cpp java kt sh html htm css scss ics vcf eml"
  ).split(" "),
);

/** A web link from free text: keeps http(s) URLs, adds https:// to things that look like a domain
 * ("example.com", "bücher.de/x", "example.com?q=1", "192.168.1.2:8080", "localhost:3000"). */
export function toWebURL(text: string | undefined): string | undefined {
  const s = text?.trim();
  if (!s || /\s/.test(s)) return undefined;
  if (/^https?:\/\//i.test(s)) return s;
  const m = /^([\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*)(:\d+)?([/?#].*)?$/u.exec(s);
  if (!m) return undefined;
  const [, host, port, rest] = m;
  if (host.toLowerCase() === "localhost") return port ? `http://${s}` : undefined;
  if (/^\d+(\.\d+){3}$/.test(host)) return `https://${s}`;
  const tld = host.slice(host.lastIndexOf(".") + 1).toLowerCase();
  // A real top-level domain has at least two letters and no digits, or is punycode ("xn--p1ai"); "i.e" or "v1.2"
  // aren't links.
  if (!host.includes(".") || !/^(\p{L}{2,}|xn--[a-z0-9-]+)$/u.test(tld)) return undefined;
  if (!rest && !port && FILE_EXTENSIONS.has(tld)) return undefined;
  return `https://${s}`;
}

/** Runs an AppleScript; `args` reach its `on run argv` handler as data, never as script text. */
function osascript(script: string, timeout: number, maxBuffer = 1024 * 1024, args: string[] = []): Promise<string> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    execFile(
      "/usr/bin/osascript",
      ["-e", script, ...args],
      { timeout, maxBuffer },
      (error: ExecFileException | null, stdout: string, stderr: string) => {
        // Not every runtime sets `killed` on a timeout, so the elapsed time tells it too.
        const timedOut = error && (error.killed || Date.now() - started >= timeout);
        if (error) reject(new Error(timedOut ? "timed out" : stderr || error.message));
        else resolve(stdout.trim());
      },
    );
  });
}

/** The front tab's scripts, per bundle id of the browser that was frontmost before the launcher opened. */
const FRONT_TAB: Record<string, { app: string; expression: string }> = {
  "com.google.Chrome": { app: "Google Chrome", expression: "URL of active tab of front window" },
  "com.apple.Safari": { app: "Safari", expression: "URL of front document" },
};

/** The front tab's web URL of the browser the user was in (Chrome or Safari; needs Automation once), else nothing:
 * a browser in the background never supplies the link. */
async function frontBrowserTab(): Promise<string | undefined> {
  const tab = (front: { app: string; expression: string }) =>
    osascript(
      `if application "${front.app}" is running then tell application "${front.app}" to return ${front.expression}`,
      3000,
    )
      .then(toWebURL)
      .catch(() => undefined);
  let frontmost: string | undefined;
  try {
    frontmost = (await getFrontmostApplication()).bundleId;
  } catch {
    // A launcher without this API: use the front tab only if exactly one of the browsers has one.
    const urls = (await Promise.all(Object.values(FRONT_TAB).map(tab))).filter((u) => u !== undefined);
    return urls.length === 1 ? urls[0] : undefined;
  }
  const front = FRONT_TAB[frontmost ?? ""];
  return front ? tab(front) : undefined;
}

/** The link to work with: argument, then selected text, then clipboard, then the front browser tab. */
export async function resolveLink(argument?: string): Promise<string | undefined> {
  return (await findLink(argument))?.url;
}

/** Like `resolveLink`, and whether the link is the front browser tab (the user is already looking at it). */
export async function findLink(argument?: string): Promise<{ url: string; frontTab: boolean } | undefined> {
  const fromArgument = toWebURL(argument);
  if (fromArgument) return { url: fromArgument, frontTab: false };
  try {
    const selected = toWebURL(await getSelectedText());
    if (selected) return { url: selected, frontTab: false };
  } catch {
    // nothing selected, or not available in this launcher
  }
  const clipboard = toWebURL(await Clipboard.readText());
  if (clipboard) return { url: clipboard, frontTab: false };
  const tab = await frontBrowserTab();
  return tab ? { url: tab, frontTab: true } : undefined;
}

type App = { name: string; path: string };
const appCache = new Map<string, App | undefined>();

/** Name and path of an app by bundle id via Spotlight, for browsers that state.json lists only through their
 * profiles (a browser with several profiles has no entry in `browsers`). Cached per command run. */
function lookupApp(id: string): App | undefined {
  if (appCache.has(id)) return appCache.get(id);
  let app: App | undefined;
  try {
    const out = execFileSync("/usr/bin/mdfind", [`kMDItemCFBundleIdentifier == '${id.replaceAll("'", "")}'`], {
      encoding: "utf8",
      timeout: 2000,
    });
    const path = out.split("\n").find((l) => l.endsWith(".app"));
    if (path) app = { name: basename(path, ".app"), path };
  } catch {
    // Spotlight unavailable: no name or icon
  }
  appCache.set(id, app);
  return app;
}

/** Name and path of a browser by bundle id: from the state file, else the installed app. */
export function browserApp(state: State | undefined, id?: string): App | undefined {
  if (!id) return undefined;
  return state?.browsers.find((b) => b.id === id) ?? lookupApp(id);
}

/** The browser's app icon, or `fallback` when the app can't be found. */
export function browserIcon(state: State | undefined, id: string | undefined, fallback: Image.ImageLike = Icon.Globe) {
  const path = browserApp(state, id)?.path;
  return path ? { fileIcon: path } : fallback;
}

/** True when every word of the search text occurs in one of the fields ("brave person 1" finds Brave's "Person 1"). */
export function matchesAllWords(search: string, fields: (string | undefined)[]): boolean {
  const haystack = fields
    .filter((f): f is string => !!f)
    .join(" ")
    .toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => haystack.includes(w));
}

const BUNDLE_ID = "com.gardenofconcepts.linkerbell";

/** Runs an AppleScript command against LinkerBell. The app answers within 20 s, with a partial list if a browser
 * hangs, so the timeout is a bit longer than that. */
function tellLinkerBell(command: string, args: string[] = []): Promise<string> {
  const script = args.length
    ? `on run argv\ntell application id "${BUNDLE_ID}" to ${command}\nend run`
    : `tell application id "${BUNDLE_ID}" to ${command}`;
  return osascript(script, 25000, 16 * 1024 * 1024, args);
}

async function tellJSON<T>(command: string): Promise<T[]> {
  return JSON.parse((await tellLinkerBell(command)) || "[]") as T[];
}

export type ApiProblem = "automation" | "timeout" | "unreachable";

/** Why an AppleScript call to LinkerBell failed: no Automation permission, the browsers took too long, or no answer. */
export function apiProblem(error: unknown): ApiProblem {
  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (message.includes("-1743") || message.includes("not authorized")) return "automation";
  if (message.includes("-1712") || message.includes("timed out")) return "timeout";
  return "unreachable";
}

/** An open tab as LinkerBell's AppleScript command `list tabs` returns it. */
export interface OpenTab {
  id: string; // short-lived (two minutes), opaque
  title: string;
  url: string;
  host: string;
  browser: string;
  profile?: string;
}

/** All open tabs, read live from the running app (nothing is stored anywhere). */
export const listTabs = () => tellJSON<OpenTab>("list tabs");

export async function focusTab(id: string): Promise<boolean> {
  return (await tellLinkerBell("focus tab (item 1 of argv)", [id])) === "true";
}

/** A bookmark as LinkerBell's AppleScript command `list bookmarks` returns it. */
export interface BrowserBookmark {
  title: string;
  url: string;
  host: string;
  folder: string;
  browser: string;
  profile?: string;
  profileID?: string; // for linkerbell://open?url=…&profile=
}

export const listBookmarks = () => tellJSON<BrowserBookmark>("list bookmarks");

/** Open windows with the title of their active tab, live from the app (`list windows`; titles never touch the disk). */
export const listWindows = () => tellJSON<BrowserWindow>("list windows");
