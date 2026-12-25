import type { AppConnections } from "../types";
import { isLocalOnly, staysInside } from "./netstat";

/**
 * Parses `lsof -i -n -P` and counts network connections per app. lsof lists a socket once per file
 * descriptor, so the same connection held by two descriptors of one process counts once (by DEVICE).
 * Listening sockets and UDP without a peer are not connections and are skipped.
 */
export function parseLsof(output: string): AppConnections[] {
  const perApp = new Map<string, Set<string>>();
  const pidsOf = new Map<string, Set<number>>();
  for (const line of output.split("\n").slice(1)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 9) continue;
    const name = cols.slice(8).join(" ");
    if (!name.includes("->")) continue;
    // The remote end: "[ipv6]:port" or "ip:port". Loopback and link-local never reach the router.
    const remote = name.split("->")[1]?.split(" ")[0] ?? "";
    const remoteIp = remote.startsWith("[") ? remote.slice(1, remote.indexOf("]")) : remote.replace(/:\d+$/, "");
    // The same addresses as the total leaves out (local network, VPN ranges), so an app never exceeds it.
    if (isLocalOnly(remoteIp) || staysInside(remoteIp)) continue;
    const app = decodeLsofName(cols[0]);
    const device = cols[5];
    const key = `${cols[1]}:${device}`;
    if (!perApp.has(app)) perApp.set(app, new Set());
    perApp.get(app)!.add(key);
    if (!pidsOf.has(app)) pidsOf.set(app, new Set());
    const pid = Number(cols[1]);
    if (Number.isInteger(pid) && pid > 0) pidsOf.get(app)!.add(pid);
  }
  return [...perApp.entries()]
    .map(([app, set]) => ({ app, count: set.size, pids: [...(pidsOf.get(app) ?? [])] }))
    .sort((a, b) => b.count - a.count || a.app.localeCompare(b.app));
}

/** lsof escapes spaces as "\x20" in command names ("Google\x20Chrome"). */
function decodeLsofName(name: string): string {
  return name.replace(/\\x([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

const BROWSERS = [
  "safari",
  "google chrome",
  "chrome",
  "chromium",
  "firefox",
  "arc",
  "brave browser",
  "brave",
  "microsoft edge",
  "opera",
  "vivaldi",
  "orion",
  "zen",
  "dia",
  "duckduckgo",
];

/**
 * The app a process belongs to, as people know it: "Google Chrome Helper (Renderer)" is Google Chrome,
 * com.apple.WebKit.Networking is Safari (or another WebKit app; Safari is the usual one).
 */
export function appDisplayName(app: string): string {
  if (/^com\.apple\.WebKit\./.test(app)) return "Safari";
  // Tailscale's network extension (App Store and standalone builds).
  if (/^(IPNExtension|io\.tailscale\.ipn\.|Tailscale)/.test(app)) return "Tailscale";
  return (
    app
      .replace(/ Helper.*$/, "")
      .replace(/ Web Content$/, "")
      .trim() || app
  );
}

export function isBrowser(app: string): boolean {
  // Full app names (lsof +c 0), plus their helper processes ("Google Chrome Helper (Renderer)"); any case.
  return /^com\.apple\.WebKit\./.test(app) || BROWSERS.includes(appDisplayName(app).toLowerCase());
}

/**
 * The app bundle a process runs from, from `ps -o pid=,comm=` lines: "/Applications/Dia.app/Contents/…/Browser
 * Helper" is Dia (its helpers are just called "Browser"), ".../Tailscale.app/.../IPNExtension" is Tailscale. The
 * outermost .app names it; processes outside an app bundle get nothing.
 */
export function parseBundleNames(output: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const line of output.split("\n")) {
    const m = line.trim().match(/^(\d+)\s+(.+)$/);
    const app = m?.[2].match(/^\/(?:.*?\/)?([^/]+)\.app\//)?.[1];
    if (m && app) out.set(Number(m[1]), app);
  }
  return out;
}

/** Names each app by its bundle where one is known, merging entries that turn out to be one app. */
export function nameApps(apps: AppConnections[], bundles: Map<number, string>): AppConnections[] {
  const merged = new Map<string, number>();
  for (const a of apps) {
    const bundle = a.pids?.map((p) => bundles.get(p)).find(Boolean);
    const name = bundle ?? a.app;
    merged.set(name, (merged.get(name) ?? 0) + a.count);
  }
  return [...merged.entries()]
    .map(([app, count]) => ({ app, count }))
    .sort((a, b) => b.count - a.count || a.app.localeCompare(b.app));
}
