import { execFile } from "child_process";
import { existsSync } from "fs";
import { homedir } from "os";
import { getFavicon, showFailureToast } from "@raycast/utils";
import { getApplications, getPreferenceValues, open, showToast, Toast } from "@raycast/api";

const CLI_NOT_FOUND =
  "The ardia CLI was not found. Install Ardia's command line tool, or set its path in the extension preferences (Ardia CLI Path). Run `which ardia` in a terminal to find it.";

const KNOWN_CLI_PATHS = [
  `${homedir()}/.local/bin/ardia`,
  "/opt/homebrew/bin/ardia",
  "/usr/local/bin/ardia",
  // Where Ardia keeps its own copy of the CLI, which is found even without a symlink in a bin folder.
  `${homedir()}/Library/Application Support/Ardia/ProgramsV3/cli/current/bin/ardia`,
];

/** Asks the user's login shell, which knows the PATH that Raycast commands don't get. */
function findInShell(): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(process.env.SHELL || "/bin/zsh", ["-lic", "command -v ardia"], { timeout: 5000 }, (err, stdout) => {
      const path = err ? undefined : stdout.trim().split("\n").pop()?.trim();
      resolve(path && path.startsWith("/") && existsSync(path) ? path : undefined);
    });
  });
}

let cachedBin: string | undefined;

async function bin(): Promise<string> {
  const custom = (getPreferenceValues<Preferences>().ardiaPath ?? "").trim();
  if (custom) return custom.replace(/^~(?=\/|$)/, homedir());
  if (cachedBin && existsSync(cachedBin)) return cachedBin;
  cachedBin = KNOWN_CLI_PATHS.find((p) => existsSync(p)) ?? (await findInShell());
  if (!cachedBin) throw new Error(CLI_NOT_FOUND);
  return cachedBin;
}

export async function ardia(args: string[], timeout = 60000, extraEnv: Record<string, string> = {}): Promise<string> {
  const file = await bin();
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      {
        timeout,
        maxBuffer: 64 * 1024 * 1024,
        env: {
          ...process.env,
          ...extraEnv,
          PATH: `${process.env.PATH}:${homedir()}/.local/bin:/opt/homebrew/bin:/usr/local/bin`,
        },
      },
      (err, stdout, stderr) => {
        if (err && (err as NodeJS.ErrnoException).code === "ENOENT") reject(new Error(CLI_NOT_FOUND));
        else if (err) reject(new Error((stderr || stdout || err.message).trim()));
        else resolve(stdout);
      },
    );
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function call<T = any>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  const out = await ardia(["call", method, "--json", "--params", JSON.stringify(params)]);
  if (!out.trim()) return null as T;
  try {
    return JSON.parse(out) as T;
  } catch {
    return out as T;
  }
}

/** Run an action, toast on success/failure. */
export async function act(title: string, fn: () => Promise<unknown>, onDone?: () => void) {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await fn();
    toast.style = Toast.Style.Success;
    toast.title = `${title} ✓`;
    onDone?.();
  } catch (e) {
    toast.hide();
    await showFailureToast(e, { title: `${title} failed` });
  }
}

export function host(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function faviconUrl(url: string) {
  return getFavicon(url);
}

export type Profile = { id: string; name: string; default?: boolean };

export async function showError(e: unknown, title: string) {
  await showFailureToast(e, { title });
}

export async function openProfileWindow(name: string) {
  const { showHUD } = await import("@raycast/api");
  try {
    const profiles = await call<Profile[]>("profiles.list");
    const q = name.trim().toLowerCase();
    const p =
      profiles.find((x) => x.name.toLowerCase() === q || x.id === name) ??
      profiles.find((x) => x.name.toLowerCase().includes(q));
    if (!p) throw new Error(`No profile matching "${name}"`);
    await call("windows.create", { profile: p.id });
    await showHUD(`New window in ${p.name}`);
  } catch (e) {
    await showFailureToast(e, { title: "Could not open window" });
  }
}

const ARDIA_BUNDLE_ID = "com.ardia.browser";

/** Bring Ardia to the front without opening anything new. */
export async function openArdia() {
  const app = (await getApplications()).find((a) => a.bundleId === ARDIA_BUNDLE_ID);
  if (!app) throw new Error("Ardia is not installed");
  await open(app.path);
}

/** Open a URL in a new Ardia tab. */
export async function openInArdia(url: string) {
  await open(url, ARDIA_BUNDLE_ID);
}

export function isLikelyUrl(input: string): boolean {
  const s = input.trim();
  if (/\s/.test(s)) return false;
  if (/^\S+:\/\//.test(s) || /^localhost(:\d+)?([/?#].*)?$/.test(s)) return true;
  return /^[\w-]+(\.[\w-]+)+(:\d+)?([/?#].*)?$/.test(s);
}

const SEARCH_URLS: Record<string, string> = {
  google: "https://www.google.com/search?q=",
  duckduckgo: "https://duckduckgo.com/?q=",
  bing: "https://www.bing.com/search?q=",
  brave: "https://search.brave.com/search?q=",
  ecosia: "https://www.ecosia.org/search?q=",
};

/** A URL as typed, with https:// added if needed, or a web search (engine from preferences) for anything else. */
export function toUrl(input: string): string {
  const s = input.trim();
  if (!isLikelyUrl(s)) {
    const base = SEARCH_URLS[getPreferenceValues<Preferences>().searchEngine ?? "google"] ?? SEARCH_URLS.google;
    return `${base}${encodeURIComponent(s)}`;
  }
  return /^\S+:\/\//.test(s) ? s : `https://${s}`;
}

type WindowTab = { id: string; url: string; title: string; active: boolean };
type WindowWithTabs = { id: string; focused?: boolean; tabs?: WindowTab[] };

/** The tab shown in the focused Ardia window, or in the first window when none is focused. */
export async function focusedTab(): Promise<WindowTab | undefined> {
  const w = await call<WindowWithTabs[] | { windows: WindowWithTabs[] }>("windows");
  const windows = Array.isArray(w) ? w : w.windows;
  const ordered = [...windows.filter((x) => x.focused), ...windows.filter((x) => !x.focused)];
  for (const win of ordered) {
    const tab = win.tabs?.find((t) => t.active);
    if (tab) return tab;
  }
  return undefined;
}

const isAsleep = (e: unknown) => e instanceof Error && /tab_asleep/.test(e.message);

/** Visible text of a tab, read in the background. A sleeping tab is woken first. */
export async function tabText(tabId: string, maxChars = 20000): Promise<string> {
  const session = `raycast-${process.pid}`;
  // ARDIA_BACKGROUND keeps Ardia from coming to the front while the page is read.
  const browse = (args: string[], timeout = 30000) =>
    ardia(["browse", "--session", session, ...args], timeout, { ARDIA_BACKGROUND: "1" });
  try {
    try {
      await browse(["tab", tabId], 20000);
    } catch (e) {
      if (!isAsleep(e)) throw e;
      await ardia(["tabs", "wake", tabId]);
      for (let attempt = 1; ; attempt++) {
        await new Promise((r) => setTimeout(r, 500));
        try {
          await browse(["tab", tabId], 20000);
          break;
        } catch (err) {
          if (attempt >= 10 || !isAsleep(err)) throw err;
        }
      }
    }
    const text = await browse(["get", "text", "body"]);
    return text.length > maxChars ? `${text.slice(0, maxChars)}\n…[truncated]` : text;
  } finally {
    await browse(["close"], 10000).catch(() => undefined);
  }
}
