import { Clipboard, getFrontmostApplication, showToast, Toast } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { spawn } from "node:child_process";
import { homedir } from "node:os";

// AppleScript that reads the front tab's address, by browser. Firefox has no AppleScript, so it falls to the clipboard.
const SAFARI = "URL of front document";
const CHROMIUM = "URL of active tab of front window";
const BROWSERS: Record<string, string> = {
  "com.apple.Safari": SAFARI,
  "com.apple.SafariTechnologyPreview": SAFARI,
  "com.google.Chrome": CHROMIUM,
  "com.google.Chrome.canary": CHROMIUM,
  "company.thebrowser.Browser": CHROMIUM,
  "com.brave.Browser": CHROMIUM,
  "com.microsoft.edgemac": CHROMIUM,
  "com.vivaldi.Vivaldi": CHROMIUM,
  "com.operasoftware.Opera": CHROMIUM,
};

const isUrl = (text?: string) =>
  !!text && /^(https?:\/\/|localhost[:/]|[\w-]+(\.[\w-]+)+(:\d+)?(\/|$))\S*$/i.test(text.trim());

// lofting takes only full addresses, so "example.com" becomes https://example.com and "localhost:3000" http://.
const withScheme = (url: string) =>
  /^https?:\/\//i.test(url) ? url : `${/^(localhost|127\.0\.0\.1)\b/i.test(url) ? "http" : "https"}://${url}`;

// The address typed, else the front browser tab's, else the clipboard's.
export async function pickUrl(typed?: string): Promise<string | undefined> {
  const url = await findUrl(typed);
  return url && withScheme(url);
}

async function findUrl(typed?: string): Promise<string | undefined> {
  if (typed?.trim()) return typed.trim();
  try {
    const app = await getFrontmostApplication();
    const read = app.bundleId && BROWSERS[app.bundleId];
    if (read) {
      const url = await runAppleScript(`tell application id "${app.bundleId}" to return ${read}`);
      if (isUrl(url)) return url.trim();
    }
  } catch {
    // no permission to ask the browser, or no window open: try the clipboard
  }
  const clip = await Clipboard.readText();
  return isUrl(clip) ? clip!.trim() : undefined;
}

// The lofting npm package, run with npx from the Node.js installed here. Pinned, so a review covers what runs.
const LOFTING = "lofting@0.1.6";
// Raycast starts commands with a short PATH, so add the places Node.js usually lives.
const PATH = [
  process.env.PATH,
  "/opt/homebrew/bin",
  "/usr/local/bin",
  `${homedir()}/.volta/bin`,
  `${homedir()}/.local/bin`,
]
  .filter(Boolean)
  .join(":");

// Runs lofting and reports on a toast. It never sends Lofting's anonymous count: Raycast doesn't allow analytics.
export async function copyToFigma(typed: string | undefined, site?: { pages: number }) {
  const url = await pickUrl(typed);
  if (!url) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No address to copy",
      message: "Type one, or open the page in your browser first.",
    });
    return;
  }
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: site ? "Copying the site…" : "Copying the page…",
    message: url,
  });
  const args = ["--yes", LOFTING, url, "--no-count", ...(site ? ["--site", "--pages", String(site.pages)] : [])];
  const child = spawn("npx", args, {
    env: { ...process.env, PATH, LOFTING_NO_COUNT: "1", NO_COLOR: "1", FORCE_COLOR: "0" },
  });
  let out = "";
  let err = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => {
    err += d;
    const line = String(d).trim().split("\n").pop();
    if (line) toast.message = line;
  });
  const code = await new Promise<number | null>((resolve) => {
    child.on("error", () => {
      err += "Lofting needs Node.js 20 or later, from nodejs.org.";
      resolve(1);
    });
    child.on("close", resolve);
  });
  if (code === 0) {
    toast.style = Toast.Style.Success;
    toast.title = "Copied. Paste into Figma.";
    toast.message = out.trim().split("\n")[0];
  } else {
    toast.style = Toast.Style.Failure;
    toast.title = code === 3 ? "Couldn't use the clipboard" : "Couldn't copy it";
    // The error's own line, not Playwright's indented call log under it.
    const lines = (code === 3 ? out : err).split("\n").filter((l) => /^\S/.test(l) && l !== "Call log:");
    toast.message = lines.pop();
  }
}
