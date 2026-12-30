import fs from "node:fs";
import type { OutgoingHttpHeaders } from "node:http";
import os from "node:os";
import path from "node:path";
import { findFirefoxProfile } from "./browsers.js";
import { AbortError, OnSpawn, runWithWatchdog } from "./run.js";
import type { AsVisitor } from "./safe-fetch.js";
import { ytDlpLead } from "./ytdlp.js";

// A link asked for as the person who opened it: under their browser's name, with the cookies that browser has for the
// link's own site. yt-dlp reads the cookies. Free of Raycast, so the worker can ask as well.

/** Who asks. Plain data, for a job's order: the browser is a yt-dlp spec, absent without Cookies from Browser. */
export type VisitorSpec = { ytdlPath: string; browser?: string };

export type Cookie = {
  name: string;
  value: string;
  /** With a leading dot, the site's subdomains get it too. */
  domain: string;
  path: string;
  secure: boolean;
  /** Seconds since 1970; absent for a session's. */
  expires?: number;
};

const ATTRIBUTES = new Set(["Domain", "Path", "Secure", "Expires", "Version"]);

/** A value as Python's `http.cookies` writes it: quoted, with `\"` and octal escapes, where it holds more than a token. */
function unquoted(value: string): string {
  if (!/^".*"$/s.test(value)) return value;
  return value
    .slice(1, -1)
    .replace(/\\([0-3][0-7]{2}|.)/gs, (_all, code: string) =>
      code.length === 3 ? String.fromCharCode(parseInt(code, 8)) : code,
    );
}

/** The cookies in yt-dlp's `%(cookies)s`: `name=value; Domain=.e.com; Path=/; Secure; Expires=1801064138; name2=…`. */
export function parseCookies(text: string): Cookie[] {
  const cookies: Cookie[] = [];
  if (/^\s*(?:NA)?\s*$/.test(text)) return cookies;
  for (const [, name, raw = ""] of text.trim().matchAll(/([^=;\s]+)(?:=("(?:[^"\\]|\\.)*"|[^;]*))?(?:;\s*|$)/g)) {
    const last = cookies.at(-1);
    if (!last || !ATTRIBUTES.has(name))
      cookies.push({ name, value: unquoted(raw), domain: "", path: "/", secure: false });
    else if (name === "Domain") last.domain = raw.toLowerCase();
    else if (name === "Path") last.path = unquoted(raw) || "/";
    else if (name === "Secure") last.secure = true;
    else if (name === "Expires" && Number(raw) > 0) last.expires = Number(raw);
  }
  return cookies.filter((cookie) => cookie.domain !== "");
}

function belongsTo(cookie: Cookie, url: URL): boolean {
  const host = url.hostname.toLowerCase();
  const site = cookie.domain.replace(/^\./, "");
  if (host !== site && !(cookie.domain.startsWith(".") && host.endsWith(`.${site}`))) return false;
  if (cookie.secure && url.protocol !== "https:") return false;
  const folder = cookie.path.endsWith("/") ? cookie.path : `${cookie.path}/`;
  return url.pathname === cookie.path || url.pathname.startsWith(folder);
}

/** The `Cookie` header a browser with `cookies` sends to `url`; undefined for none. */
export function cookieHeader(cookies: Cookie[], url: URL): string | undefined {
  const sent = cookies.filter(
    // A header holds printable Latin-1 only: anything else would fail the request.
    (cookie) => belongsTo(cookie, url) && /^[\x20-\x7e\x80-\xff]*$/.test(`${cookie.name}${cookie.value}`),
  );
  return sent.map(({ name, value }) => `${name}=${value}`).join("; ") || undefined;
}

/** `cookies` as a file of Netscape's format, which monolith reads. */
export function cookieFile(cookies: Cookie[]): string {
  const lines = cookies
    .filter(({ name, value }) => !/[\t\r\n]/.test(name + value))
    .map((c) =>
      [
        c.domain,
        c.domain.startsWith(".") ? "TRUE" : "FALSE",
        c.path,
        c.secure ? "TRUE" : "FALSE",
        c.expires ?? 0,
        c.name,
        c.value,
      ].join("\t"),
    );
  return `# Netscape HTTP Cookie File\n${lines.join("\n")}\n`;
}

/** Firefox's version where the browser's own can't be read. */
const RECENT_FIREFOX = 162;
const FIREFOX_PROFILES = {
  win: "AppData/Roaming/Mozilla/Firefox/Profiles",
  mac: "Library/Application Support/Firefox/Profiles",
  linux: ".mozilla/firefox",
};

/** The Firefox version of the profile's browser. A fork numbers its own releases, but its `platform.ini` tells. */
function firefoxVersion(profile: string): number | undefined {
  const read = (file: string, key: string) => {
    try {
      return new RegExp(`^${key}=(.+?)\\s*$`, "m").exec(fs.readFileSync(file, "utf8"))?.[1];
    } catch {
      return undefined;
    }
  };
  const compatibility = path.join(profile, "compatibility.ini");
  const app = read(compatibility, "LastPlatformDir");
  const version = parseInt((app && read(path.join(app, "platform.ini"), "Milestone")) || "", 10);
  const own = version || parseInt(read(compatibility, "LastVersion") ?? "", 10);
  return own >= 100 ? own : undefined;
}

/**
 * The name to ask under: Firefox on this system, in the version of the chosen browser when that is Firefox or built on
 * it, and in a recent one for any other browser.
 */
export function browserName(browser: string | undefined, platform: NodeJS.Platform = process.platform): string {
  const spec = /^firefox(?::(?!:)(.+?))?(?:::.*)?$/s.exec(browser ?? "");
  const profile = spec && (spec[1] ?? findFirefoxProfile(FIREFOX_PROFILES));
  const version = (profile && firefoxVersion(profile)) || RECENT_FIREFOX;
  const system =
    platform === "win32"
      ? "Windows NT 10.0; Win64; x64"
      : platform === "darwin"
        ? "Macintosh; Intel Mac OS X 10.15"
        : "X11; Linux x86_64";
  return `Mozilla/5.0 (${system}; rv:${version}.0) Gecko/20100101 Firefox/${version}.0`;
}

/** What a browser says of the page that shows `part`: the page to its own site, the site alone to any other. */
function refererOf(page: URL, part: URL): string | undefined {
  if (page.protocol === "https:" && part.protocol !== "https:") return undefined;
  return part.origin === page.origin ? `${page.origin}${page.pathname}${page.search}` : `${page.origin}/`;
}

/** How long reading the browser's cookies may take. */
const COOKIES_MS = 20_000;

export class Visitor implements AsVisitor {
  /** The browser's name, as in the `User-Agent` header. */
  readonly name: string;
  private readonly known = new Map<string, Promise<Cookie[]>>();
  /** The browser's cookies can't be read (Chrome on Windows): the rest is asked for as a guest. */
  private unreadable = false;
  /** Whether any page was asked for with the browser's cookies: the link's own, or one it led to. */
  usedLogin = false;

  constructor(
    private readonly spec: VisitorSpec,
    private readonly onSpawn?: OnSpawn,
  ) {
    this.name = browserName(spec.browser);
  }

  /**
   * The browser's cookies for `url`'s site: none without a browser, and none when they can't be read. Asked for once
   * per host. Only that site's leave yt-dlp, and nothing is written to the disk.
   */
  async cookies(url: URL, signal?: AbortSignal): Promise<Cookie[]> {
    if (!this.spec.browser || this.unreadable) return [];
    let asked = this.known.get(url.hostname);
    if (!asked) {
      asked = this.readCookies(url, this.spec.browser, signal);
      this.known.set(url.hostname, asked);
    }
    try {
      return await asked;
    } catch (error) {
      this.known.delete(url.hostname);
      if (error instanceof AbortError) throw error;
      this.unreadable = true;
      return [];
    }
  }

  private async readCookies(url: URL, browser: string, signal?: AbortSignal): Promise<Cookie[]> {
    // As over https, so that the ones for a safe connection are among them; `belongsTo` keeps them to it.
    const address = new URL(url);
    address.protocol = "https:";
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "the-downloader-"));
    try {
      const info = path.join(folder, "link.json");
      const link = { id: "link", title: "link", ext: "html", extractor: "generic", extractor_key: "Generic" };
      fs.writeFileSync(info, JSON.stringify({ ...link, url: address.href, webpage_url: url.href }));
      let printed = "";
      const { code, stderr } = await runWithWatchdog(
        this.spec.ytdlPath,
        // Nothing is requested: the "video" is the link itself, and what is printed are the cookies it would get.
        [
          ...ytDlpLead(),
          "--cookies-from-browser",
          browser,
          "--load-info-json",
          info,
          "--skip-download",
          "--no-warnings",
          "--quiet",
          "--print",
          "%(cookies)s",
        ],
        {
          idleMs: COOKIES_MS,
          abortSignal: signal,
          onSpawn: this.onSpawn,
          onStdoutChunk: (chunk) => (printed += chunk),
        },
      );
      if (code !== 0) throw new Error(stderr.trim() || `yt-dlp exited with code ${code}`);
      return parseCookies(printed);
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  }

  /** True when the browser has cookies for `url`: the answer may be another one with them. */
  async signedIn(url: URL, signal?: AbortSignal): Promise<boolean> {
    return cookieHeader(await this.cookies(url, signal), url) !== undefined;
  }

  /** The headers the browser opens `url` with. */
  async headers(url: URL, signal?: AbortSignal): Promise<OutgoingHttpHeaders> {
    const cookie = cookieHeader(await this.cookies(url, signal), url);
    if (cookie) this.usedLogin = true;
    return {
      "user-agent": this.name,
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "accept-language": "en-US,en;q=0.5",
      "upgrade-insecure-requests": "1",
      "sec-fetch-dest": "document",
      "sec-fetch-mode": "navigate",
      "sec-fetch-site": "none",
      "sec-fetch-user": "?1",
      ...(cookie ? { cookie } : {}),
    };
  }

  /**
   * Who asks for the pictures and files of the page at `url`: the same person, from the cookies read for the page. They
   * go to the page's own site alone, and the browser isn't asked about any other. Every site is told which page shows
   * them, as a browser tells it: some (Fandom) give a picture to nobody else.
   */
  async partsOf(url: string, signal?: AbortSignal): Promise<AsVisitor> {
    const page = new URL(url);
    const cookies = await this.cookies(page, signal);
    return {
      headers: async (part) => {
        const cookie = cookieHeader(cookies, part);
        const referer = refererOf(page, part);
        return { "user-agent": this.name, ...(referer ? { referer } : {}), ...(cookie ? { cookie } : {}) };
      },
    };
  }
}
