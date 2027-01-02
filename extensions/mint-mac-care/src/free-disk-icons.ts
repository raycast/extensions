/**
 * Free Disk's row icons (2026-11-23), as the Disk page's drawer wears them (`DiskDrawerIcons.swift`): the app that owns a
 * row when one does, else the folder, else the file's type. macOS draws each one once (`NSWorkspace`, through one
 * `osascript` call for every icon not seen yet), it is kept as a small PNG under the extension's support folder, and
 * the pane embeds it in the row's picture. Nothing here reads a file's content or asks Mint anything.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import type { Entry } from "./mint-panes";

/**
 * Owners Mint names whose storage is not inside their bundle; the first installed name wins. The same table as the
 * Disk page's (`DiskDrawerIcons.applications`), matched on the start of the row's name.
 */
export const APP_NAMES: Record<string, string[]> = {
  codex: ["Codex", "ChatGPT"],
  claude: ["Claude"],
  "claude code": ["Claude"],
  "claude desktop": ["Claude"],
  cursor: ["Cursor"],
  "gemini cli": ["Gemini"],
  alder: ["Alder"],
  xcode: ["Xcode"],
  simulators: ["Xcode"],
  "ios simulators": ["Xcode"],
  "simulator runtimes": ["Xcode"],
  "visual studio code": ["Visual Studio Code"],
  "vs code": ["Visual Studio Code"],
  chrome: ["Google Chrome"],
  "google chrome": ["Google Chrome"],
  safari: ["Safari"],
  firefox: ["Firefox"],
  spotify: ["Spotify"],
  slack: ["Slack"],
  docker: ["Docker"],
  discord: ["Discord"],
  telegram: ["Telegram"],
  wechat: ["WeChat"],
  photos: ["Photos"],
  music: ["Music"],
  podcasts: ["Podcasts"],
  iphone: ["Finder"],
};

/** An agent's conversations wear its app (the surface's `agentSource`). */
const AGENT_APPS: Record<string, string[]> = {
  claude: ["Claude"],
  claudeCode: ["Claude"],
  codex: ["Codex", "ChatGPT"],
  cursor: ["Cursor"],
  gemini: ["Gemini"],
};

/** The app names a row belongs to: its agent, else the longest table name its own name starts with. */
export function ownerNames(entry: Pick<Entry, "title" | "item">): string[] | undefined {
  const agent = entry.item?.agentSource;
  if (agent && AGENT_APPS[agent]) return AGENT_APPS[agent];
  const title = entry.title.trim().toLowerCase();
  let best: string | undefined;
  for (const name of Object.keys(APP_NAMES)) {
    if (!title.startsWith(name)) continue;
    // A whole word: "Claude 分区" and "Xcode DerivedData", not "Claudette".
    const next = title.charAt(name.length);
    if (next && /[\p{L}\p{N}]/u.test(next) && !/[⺀-鿿]/u.test(next)) continue;
    if (!best || name.length > best.length) best = name;
  }
  return best ? APP_NAMES[best] : undefined;
}

/** What the icon code asks of the disk: what a path is, and where an app by one of these names is installed. */
export type Probe = { kind(path: string): "dir" | "file" | "none"; app(names: string[]): string | undefined };

/**
 * A row's icon, as a key: `bundle:<app>` for an app's own icon, `folder`, `type:<ext>` for a file of that type, or
 * `file` for a file with none. Rows that share a face share a key, so each is drawn once.
 */
export function iconKeyOf(entry: Pick<Entry, "title" | "path" | "item">, probe: Probe): string {
  const inBundle = entry.path.match(/^(.*?\.app)(?:\/|$)/);
  if (inBundle) return `bundle:${inBundle[1]}`;
  const names = ownerNames(entry);
  const app = names ? probe.app(names) : undefined;
  if (app) return `bundle:${app}`;
  const kind = probe.kind(entry.path);
  const ext = extname(entry.path).slice(1).toLowerCase();
  if (kind === "dir" || (kind === "none" && !ext)) return "folder";
  return /^[a-z0-9]{1,12}$/.test(ext) ? `type:${ext}` : "file";
}

const APP_ROOTS = () => [
  "/Applications",
  "/System/Applications",
  "/System/Applications/Utilities",
  "/System/Library/CoreServices",
  join(homedir(), "Applications"),
];

/** The disk as it is, each answer kept for the life of the command (a Scan lists the same paths again). */
export function diskProbe(): Probe {
  const kinds = new Map<string, "dir" | "file" | "none">();
  const apps = new Map<string, string | undefined>();
  return {
    kind(path) {
      let kind = kinds.get(path);
      if (kind === undefined) {
        try {
          kind = statSync(path).isDirectory() ? "dir" : "file";
        } catch {
          kind = "none";
        }
        kinds.set(path, kind);
      }
      return kind;
    },
    app(names) {
      const key = names.join("|");
      if (!apps.has(key)) {
        let found: string | undefined;
        for (const name of names) {
          found = APP_ROOTS()
            .map((root) => join(root, `${name}.app`))
            .find((candidate) => existsSync(candidate));
          if (found) break;
        }
        apps.set(key, found);
      }
      return apps.get(key);
    },
  };
}

/** The icon PNG's side in pixels: 18 pt at 2x. */
export const ICON_PIXELS = 36;
/** How long a folder's or a file type's icon is kept before macOS draws it again (an app's goes with its bundle). */
const KEPT_MS = 7 * 24 * 3_600_000;

/** One icon macOS draws: where it goes, and what to draw (`iconForFile` for an app, `iconForFileType` otherwise). */
export type IconJob = { out: string; file?: string; type?: string };
export type Render = (jobs: IconJob[]) => Promise<void>;

const icons = new Map<string, string>();
const missed = new Set<string>();
let queue: Promise<unknown> = Promise.resolve();

/** The icons drawn so far, as data URIs by key. */
export function knownIcons(): Map<string, string> {
  return new Map(icons);
}

function fileName(key: string): string {
  return `${createHash("sha1").update(key).digest("hex").slice(0, 16)}.png`;
}

function fresh(png: string, key: string, now: number): boolean {
  try {
    const made = statSync(png).mtimeMs;
    if (key.startsWith("bundle:")) return made >= statSync(key.slice("bundle:".length)).mtimeMs;
    return now - made < KEPT_MS;
  } catch {
    return false;
  }
}

/**
 * Every icon `keys` names, as data URIs: from memory, else from `dir`, else drawn by macOS in one call. An icon macOS
 * cannot draw is not asked for again in this command; its row keeps the drawn glyph.
 */
export function loadIcons(
  keys: Iterable<string>,
  dir: string,
  render: Render = renderIcons,
  now = Date.now(),
): Promise<Map<string, string>> {
  const wanted = [...new Set(keys)].filter((key) => !icons.has(key) && !missed.has(key));
  if (!wanted.length) return Promise.resolve(knownIcons());
  const next = queue.then(async () => {
    const jobs: Array<IconJob & { key: string }> = [];
    try {
      mkdirSync(dir, { recursive: true });
    } catch {
      // No folder to keep them in: the rows keep their glyphs.
      wanted.forEach((key) => missed.add(key));
      return knownIcons();
    }
    for (const key of wanted) {
      if (icons.has(key) || missed.has(key)) continue;
      const out = join(dir, fileName(key));
      if (fresh(out, key, now)) {
        icons.set(key, `data:image/png;base64,${readFileSync(out).toString("base64")}`);
        continue;
      }
      if (key.startsWith("bundle:")) jobs.push({ key, out, file: key.slice("bundle:".length) });
      else if (key === "folder") jobs.push({ key, out, type: "public.folder" });
      else if (key.startsWith("type:")) jobs.push({ key, out, type: key.slice("type:".length) });
      else jobs.push({ key, out, type: "public.data" });
    }
    if (jobs.length) {
      // What this call draws is written from now on (a second's slack for the file system's clock); an older file
      // left where a job's goes was not drawn now.
      const drawnFrom = Date.now() - 1_000;
      try {
        await render(jobs);
      } catch {
        // Some or none were drawn: each is read below, and a missing one is missed.
      }
      for (const job of jobs) {
        try {
          if (statSync(job.out).mtimeMs < drawnFrom) throw new Error("not drawn");
          icons.set(job.key, `data:image/png;base64,${readFileSync(job.out).toString("base64")}`);
        } catch {
          missed.add(job.key);
        }
      }
    }
    return knownIcons();
  });
  queue = next.catch(() => undefined);
  return next;
}

/** Forgets every icon in memory (the tests' fresh start). */
export function forgetIcons(): void {
  icons.clear();
  missed.clear();
}

/** Draws each job's icon with AppKit at `ICON_PIXELS`, as the Disk page does (`NSWorkspace`), in one `osascript`. */
const JXA = `ObjC.import('AppKit');
function run(argv) {
  const px = Number(argv[0]);
  const ws = $.NSWorkspace.sharedWorkspace;
  for (let i = 1; i + 2 < argv.length + 1; i += 3) {
    try {
      const image = argv[i] === 'file' ? ws.iconForFile(argv[i + 1]) : ws.iconForFileType(argv[i + 1]);
      const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, px, px, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
      const context = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
      $.NSGraphicsContext.saveGraphicsState;
      $.NSGraphicsContext.setCurrentContext(context);
      image.drawInRectFromRectOperationFraction($.NSMakeRect(0, 0, px, px), $.NSZeroRect, $.NSCompositingOperationSourceOver, 1);
      context.flushGraphics;
      $.NSGraphicsContext.restoreGraphicsState;
      rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $()).writeToFileAtomically(argv[i + 2], true);
    } catch (error) {}
  }
  return '';
}`;

export function renderIcons(jobs: IconJob[]): Promise<void> {
  const args = ["-l", "JavaScript", "-e", JXA, String(ICON_PIXELS)];
  for (const job of jobs) args.push(job.file ? "file" : "type", job.file ?? job.type ?? "public.data", job.out);
  return new Promise((resolve, reject) => {
    execFile("/usr/bin/osascript", args, { timeout: 15_000 }, (error) => (error ? reject(error) : resolve()));
  });
}

const oneProbe = diskProbe();
/** The installed app a named owner belongs to ("Claude Code": Claude), for a row whose storage is not in it. */
export function appFor(title: string): string | undefined {
  const names = ownerNames({ title });
  return names ? oneProbe.app(names) : undefined;
}
