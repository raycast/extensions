import * as fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { decodeHtml } from "./charset.js";
import { safeFolderName } from "./download-name.js";
import { DEFAULT_IDLE_MS, OnSpawn, runWithWatchdog } from "./run.js";
import { OWN_USER_AGENT } from "./safe-fetch.js";
import { uniqueFilePath } from "./unique-path.js";
import { type Visitor, cookieFile } from "./visitor.js";

export type MonolithSaveOptions = {
  url: string;
  /** Full path of the .html file monolith will write. */
  outputPath: string;
  /** True selects Lightweight mode (`--no-js`). */
  noJavaScript: boolean;
  /** Idle-watchdog window in ms. Defaults to DEFAULT_IDLE_MS if omitted. */
  idleMs?: number;
  /** Aborting cancels the save mid-flight. */
  abortSignal?: AbortSignal;
  /** Called with the tool's pid right after it is spawned, so the worker can end it later. */
  onSpawn?: OnSpawn;
  /** The person to read the page as: signed in where their browser is, and when the site refuses monolith. */
  visitor?: Visitor;
  /** Where the cookies are while monolith runs. Defaults to the system's temporary folder. */
  workDir?: string;
};

/** How one run of monolith asks. */
type RunAs = {
  /** The name to ask with, instead of the browser's monolith gives. */
  userAgent?: string;
  /** A file of the cookies to send. */
  cookieFile?: string;
  /** The page itself, read already: only its parts are fetched. */
  page?: { url: string; html: string };
};

/**
 * Build monolith CLI args. monolith writes the self-contained HTML to `outputPath`,
 * named by its file name alone: monolith 2.10 on Windows can't open an absolute
 * `--output` path (`C:\…` panics with "could not prepare output … cannot find the
 * path specified"), so `runMonolithSave` runs it inside the output's folder.
 */
export function buildMonolithArgs(o: MonolithSaveOptions & RunAs): string[] {
  const args = ["--output", path.basename(o.outputPath)];
  if (o.noJavaScript) args.push("--no-js");
  if (o.userAgent) args.push("--user-agent", o.userAgent);
  if (o.cookieFile) args.push("--cookie-file", o.cookieFile);
  if (o.page) args.push("--base-url", o.page.url, "-");
  else args.push(o.url);
  return args;
}

/** `text` with its escaped letters readable (`Je%C5%BEek` is `Ježek`); what isn't UTF-8 stays as it is. */
function readable(text: string): string {
  return text.replace(/(?:%[\da-f]{2})+/gi, (escaped) => {
    try {
      return decodeURIComponent(escaped);
    } catch {
      return escaped;
    }
  });
}

/**
 * Derive a filesystem-safe `.html` filename from a URL — its host, path, and
 * query string, with separators and unsafe characters replaced by "-". Falls
 * back to "webpage.html" for an unparseable URL.
 */
export function webpageFilename(url: string): string {
  let raw = "webpage";
  try {
    const hasProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(url);
    const u = new URL(hasProtocol ? url : `https://${url}`);
    raw = `${u.hostname.replace(/^www\./, "")}${readable(u.pathname)}${readable(u.search)}`;
  } catch {
    // keep the "webpage" fallback
  }
  const safe = safeFolderName(raw)
    .replace(/[%=&\s-]+/g, "-")
    .replace(/^[-.]+/, "");
  // Cut on a code point, not inside a surrogate pair.
  const kept = [...safe].slice(0, 150).join("");
  return `${kept.replace(/[-.]+$/, "") || "webpage"}.html`;
}

/**
 * Where to save `url` in `folder`: its `webpageFilename`, numbered (`… (2).html`)
 * when that name is taken, so saving a page again never overwrites the earlier copy.
 */
export function webpageOutputPath(folder: string, url: string, exists: (p: string) => boolean = fs.existsSync): string {
  return uniqueFilePath(folder, webpageFilename(url).replace(/\.html$/, ""), "html", exists);
}

/**
 * `webpageOutputPath`, with the name taken on disk at once — an empty file that
 * monolith then writes over — so two saves of the same page started together
 * (the Download form and Fast Download) can't pick the same name.
 */
export function reserveWebpagePath(folder: string, url: string): string {
  // lstat, not existsSync: a broken symlink with the name exists for the
  // exclusive create below, so existsSync would offer that name forever.
  const taken = (p: string) => fs.lstatSync(p, { throwIfNoEntry: false }) !== undefined;
  for (;;) {
    const candidate = webpageOutputPath(folder, url, taken);
    try {
      fs.writeFileSync(candidate, "", { flag: "wx" });
      return candidate;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

/** Remove the file `reserveWebpagePath` made when nothing was saved into it. */
function releaseEmpty(filePath: string) {
  try {
    if (fs.statSync(filePath).size === 0) fs.unlinkSync(filePath);
  } catch {
    // already gone
  }
}

export type MonolithResult = { filePath: string };

/** A page's part, or the page, that the site refused (`https://…/a.png (429 Too Many Requests)`), as monolith says it. */
const REFUSED = /\((?:401|403|429) /g;
const THROTTLED = /\(429 /;

async function runOnce(binaryPath: string, options: MonolithSaveOptions & RunAs) {
  let refused = 0;
  let throttled = false;
  const result = await runWithWatchdog(binaryPath, buildMonolithArgs(options), {
    cwd: path.dirname(options.outputPath),
    idleMs: options.idleMs ?? DEFAULT_IDLE_MS,
    abortSignal: options.abortSignal,
    onSpawn: options.onSpawn,
    input: options.page?.html,
    onStderrChunk: (text) => {
      refused += text.match(REFUSED)?.length ?? 0;
      throttled ||= THROTTLED.test(text);
    },
  });
  return { ...result, refused, throttled };
}

/**
 * Save the page once more under the extension's own name, which a site that turns away a browser's name answers
 * (`OWN_USER_AGENT`): in place of the first copy when more of the page is there.
 */
async function saveWithOwnName(
  binaryPath: string,
  options: MonolithSaveOptions & RunAs,
  refused: number,
): Promise<void> {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "the-downloader-"));
  const outputPath = path.join(folder, path.basename(options.outputPath));
  try {
    const again = await runOnce(binaryPath, { ...options, outputPath, userAgent: OWN_USER_AGENT });
    if (again.code !== 0 || again.refused >= refused) return;
    // Beside the first copy, then over it: a copy that fails (a full disk) leaves the first one whole.
    const fuller = `${options.outputPath}.part`;
    fs.copyFileSync(outputPath, fuller, fs.constants.COPYFILE_EXCL);
    try {
      fs.renameSync(fuller, options.outputPath);
    } catch {
      fs.rmSync(fuller, { force: true });
    }
  } catch (error) {
    // The first copy is there: only a stop ends the save.
    if (options.abortSignal?.aborted) throw error;
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

/** `html` saying that it is UTF-8, which it is once decoded: monolith is told a page's encoding by the page alone. */
function asUtf8(html: string): string {
  const declared = /(<meta[^>]*?\bcharset\s*=\s*["']?)[\w.:-]+/i;
  if (declared.test(html)) return html.replace(declared, "$1utf-8");
  const head = /<head(?=[\s>])[^>]*>/i.exec(html);
  const at = head ? head.index + head[0].length : (/^\s*<!doctype[^>]*>/i.exec(html)?.[0].length ?? 0);
  return `${html.slice(0, at)}<meta charset="utf-8">${html.slice(at)}`;
}

/** The page as the person's browser gets it (see `Visitor.page`). */
async function readPage({ url, visitor, abortSignal }: MonolithSaveOptions): Promise<RunAs["page"]> {
  const page = await visitor?.page(url, abortSignal);
  return page && { url: page.url, html: asUtf8(decodeHtml(page.body)) };
}

type Run = { code: number | null; stderr: string };

/** The runs one save takes: the first that works, and a second where its parts were refused. */
async function save(binaryPath: string, options: MonolithSaveOptions, person: RunAs): Promise<Run> {
  let page: RunAs["page"];
  let run = await runOnce(binaryPath, { ...options, ...person });
  if (run.code !== 0 && run.refused > 0) {
    page = await readPage(options);
    if (page) run = await runOnce(binaryPath, { ...options, ...person, page });
    if (run.code !== 0) return runOnce(binaryPath, { ...options, userAgent: OWN_USER_AGENT });
  }
  if (run.code === 0 && run.throttled) {
    // The site knows the person by their cookies, not by this name: their page is handed over, or what is saved stays.
    if (person.cookieFile) page ??= await readPage(options);
    if (page || !person.cookieFile) await saveWithOwnName(binaryPath, { ...options, page }, run.refused);
  }
  return run;
}

/** What the name of a folder with the browser's cookies for a page begins with. */
const COOKIE_FOLDER = "visit-";

/** Remove the cookies that a worker ended from outside left in its job's folder. */
export function discardCookies(workDir: string): void {
  try {
    for (const name of fs.readdirSync(workDir)) {
      if (name.startsWith(COOKIE_FOLDER)) fs.rmSync(path.join(workDir, name), { recursive: true, force: true });
    }
  } catch {
    /* they go with the job's folder */
  }
}

/**
 * Run monolith. Resolves with the saved file path on a zero exit; rejects with
 * the stderr text on a non-zero exit or with a watchdog kill if monolith stalls.
 * monolith writes the file itself via `--output`; when the save fails, an
 * empty file left at that path (the name reserved by `reserveWebpagePath`) is
 * removed. There is no progress callback — monolith emits no parseable
 * progress stream. With a `visitor` signed in to the site, the page is read with
 * that login. A site that turns monolith away is asked as the visitor's browser
 * would ask, and then under the extension's own name.
 */
export async function runMonolithSave(binaryPath: string, options: MonolithSaveOptions): Promise<MonolithResult> {
  const { visitor } = options;
  let result: Run;
  let jar: string | undefined;
  try {
    const cookies = (await visitor?.cookies(new URL(options.url), options.abortSignal)) ?? [];
    if (visitor && cookies.length > 0) {
      jar = fs.mkdtempSync(path.join(options.workDir ?? os.tmpdir(), COOKIE_FOLDER));
      fs.writeFileSync(path.join(jar, "cookies.txt"), cookieFile(cookies), { mode: 0o600 });
    }
    const person = jar && visitor ? { userAgent: visitor.name, cookieFile: path.resolve(jar, "cookies.txt") } : {};
    result = await save(binaryPath, options, person);
  } catch (error) {
    releaseEmpty(options.outputPath);
    throw error;
  } finally {
    if (jar) fs.rmSync(jar, { recursive: true, force: true });
  }
  if (result.code === 0) return { filePath: options.outputPath };
  releaseEmpty(options.outputPath);
  throw new Error(result.stderr.trim() || `monolith exited with code ${result.code}`);
}
