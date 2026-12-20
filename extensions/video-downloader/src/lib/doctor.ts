// Pure helpers behind the setup checks: no @raycast/api imports, so they can be
// unit tested outside Raycast.

// A yt-dlp older than this many days gets a nudge to update. YouTube changes its
// player every few weeks, and each change can break older releases.
export const STALE_YTDLP_DAYS = 30;

export type CookieCheck = { browser: string; count: number } | { browser: string; error: string };

export type YtdlpDiagnostics = {
  version?: string;
  channel?: string;
  // How yt-dlp was installed, as it reports itself: "pip" (Homebrew), "zip", "exe", ...
  installMethod?: string;
  // `usable`: e.g. ["deno-2.9.8"]; empty when yt-dlp found none on its PATH.
  // `unusable`: found but marked "(unsupported)" (too old) or "(unknown)".
  // `disabled`: JavaScript runtimes are turned off in yt-dlp's configuration.
  jsRuntimes: { usable: string[]; unusable: string[]; disabled: boolean };
  // The challenge solver package YouTube needs (yt-dlp-ejs), when it is installed.
  ejsVersion?: string;
  // Present only when yt-dlp was asked to read cookies from a browser and got
  // as far as trying.
  cookies?: CookieCheck;
  // The last "ERROR:" message, e.g. a broken yt-dlp config that stopped it early.
  fatalError?: string;
};

// Parse the verbose header that `yt-dlp -v [--cookies-from-browser <browser>]`
// prints before it complains that no URL was given. One run answers every
// check: version, JS runtime, solver package, and whether cookies can be read.
// Pass the browser that was requested: not every browser's extractor logs an
// "Extracting cookies from" line before it fails (Safari doesn't).
export function parseYtdlpDiagnostics(output: string, cookieBrowser?: string): YtdlpDiagnostics {
  const versionMatch = /yt-dlp version (\w+)@(\S+).*?(?:\((\w+)\))?\s*$/m.exec(output);
  const runtimes = /^\[debug\] JS runtimes: (.+)$/m.exec(output)?.[1].trim();
  const ejsVersion = /\byt_dlp_ejs-([\d.]+)/.exec(output)?.[1];

  const lines = output.split(/\r?\n/).map((line) => line.trim());
  const fatalError = lastErrorLine(lines)?.replace(/^ERROR:\s*/, "");

  let cookies: CookieCheck | undefined;
  const extracted = /^Extracted (\d+) cookies from (\S+)/m.exec(output);
  // A failed extraction ends in a Python exception line ("FileNotFoundError: ...",
  // "PermissionError: ...") or a yt-dlp "ERROR: ..." line.
  const failure = lines.filter((line) => /^(\w+Error|ERROR):/.test(line)).at(-1);
  // Evidence that yt-dlp got to the cookie step, so a failure is about cookies
  // and not, say, a config error that stopped it first.
  const triedCookies =
    /^Extracting cookies from/m.test(output) || /cookies\.py/.test(output) || /cookie/i.test(failure ?? "");
  if (extracted) {
    cookies = { browser: extracted[2], count: Number(extracted[1]) };
  } else if (cookieBrowser && triedCookies) {
    cookies = {
      browser: cookieBrowser,
      error: failure?.replace(/^(\w+Error|ERROR):\s*/, "") ?? "yt-dlp could not read this browser's cookies",
    };
  }

  return {
    version: versionMatch?.[2],
    channel: versionMatch?.[1],
    installMethod: versionMatch?.[3],
    fatalError,
    jsRuntimes: parseJsRuntimes(runtimes),
    ejsVersion,
    cookies,
  };
}

// "none", "none (disabled)", or a list such as
// "bun (unknown), deno-1.40.0 (unsupported), node-24.1.0" (YoutubeDL.print_debug_header).
function parseJsRuntimes(line: string | undefined): YtdlpDiagnostics["jsRuntimes"] {
  if (!line || line === "none") return { usable: [], unusable: [], disabled: false };
  if (line === "none (disabled)") return { usable: [], unusable: [], disabled: true };
  const entries = line.split(/,\s*/);
  const isUnusable = (entry: string) => /\((unsupported|unknown)\)$/.test(entry);
  return {
    usable: entries.filter((entry) => !isUnusable(entry)),
    unusable: entries.filter(isUnusable),
    disabled: false,
  };
}

// yt-dlp versions are release dates (2026.10.26, or 2026.12.06.233045 for a
// nightly), so a version's age needs no network call.
export function getYtdlpAgeDays(version: string, now: Date = new Date()): number | undefined {
  const match = /^(\d{4})\.(\d{1,2})\.(\d{1,2})/.exec(version.trim());
  if (!match) return undefined;
  const [year, month, day] = match.slice(1).map(Number);
  const released = new Date(year, month - 1, day);
  // Reject rollovers such as 2026.13.40, which Date silently turns into a real date.
  if (released.getFullYear() !== year || released.getMonth() !== month - 1 || released.getDate() !== day) {
    return undefined;
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today.getTime() - released.getTime()) / 86_400_000);
}

export function isYtdlpStale(ageDays: number | undefined): boolean {
  return ageDays !== undefined && ageDays > STALE_YTDLP_DAYS;
}

export function lastErrorLine(lines: string[]): string | undefined {
  return lines.filter((line) => line.trim().startsWith("ERROR:")).at(-1);
}

// Signs that yt-dlp couldn't decode the site's player, which a newer release
// (or a missing JavaScript runtime) explains. On YouTube these arrive as
// WARNING lines before the fatal ERROR.
const EXTRACTION_SIGNALS = [
  /n challenge solving failed/i,
  /only images are available for download/i,
  /signature extraction failed/i,
  /nsig extraction failed/i,
];

// The fatal errors such a failure ends in: no usable formats were left. Any
// other fatal error (sign-in, unavailable, a disk write) has its own cause even
// when an extraction warning came first, and updating yt-dlp won't fix it.
const NO_FORMATS_ERROR =
  /requested format is not available|no video formats found|nsig extraction failed|signature extraction failed/i;

// yt-dlp names DRM as the cause ("This video is DRM protected and only images
// are available..."), and no update can get past it.
const DRM = /drm protected/i;

export function isOutdatedYtdlpError(stderr: string): boolean {
  if (DRM.test(stderr)) return false;
  const fatal = lastErrorLine(stderr.split(/\r?\n/));
  return (
    fatal !== undefined && NO_FORMATS_ERROR.test(fatal) && EXTRACTION_SIGNALS.some((signal) => signal.test(stderr))
  );
}
