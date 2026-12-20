import fs from "node:fs";
import path from "node:path";
import { parseHTML } from "linkedom";
import { decodeHtml } from "./charset.js";
import { safeDeviceName } from "./platform-paths.js";
import { markdownLinks, rewriteLinkTargets } from "./markdown-text.js";
import { ASSETS_FOLDER, assetLink, replaceFile, reserveAssetsDir } from "./page-markdown.js";
import { AbortError } from "./run.js";
import { safeDownload, safeFetch } from "./safe-fetch.js";
import { TEXT_TYPES, isMarkdownFile, slimHtml } from "./sources/page.js";

// The files a web page links to — a paper's PDF, its slides, a data archive —
// saved beside the page. monolith and the Markdown mode keep what a page
// shows; a document behind a link is not part of it and would otherwise stay
// on the web.

/** A file a page links to. */
export type LinkedFile = {
  /** Its address, without a `#fragment`. */
  url: string;
  /** The file name it is saved under, from the address. */
  name: string;
  /** The text of the link that points at it, when it has any. */
  label: string;
};

/** Most files listed for one page. */
export const MAX_LINKED_FILES = 50;
/** The largest single file saved; a bigger one stays on the web. */
export const MAX_LINKED_FILE_BYTES = 500 * 1024 * 1024;
/** Stop saving more once a page's files add up to this. */
export const MAX_LINKED_TOTAL_BYTES = 2 * 1024 * 1024 * 1024;

/**
 * What counts as a file by its extension: documents, slides and sheets,
 * archives, media, and the data and 3D formats research pages attach. Not web
 * pages, not the pictures a page shows (the Markdown mode's Images option
 * saves those), and never programs or installers.
 */
const FILE_EXTENSIONS = new Set(
  [
    "pdf ps eps djvu epub mobi doc docx odt rtf tex bib ris",
    "ppt pptx pps ppsx odp key xls xlsx ods csv tsv",
    "zip 7z rar tar gz tgz bz2 xz zst",
    "mp4 m4v mov webm mkv avi wmv mp3 m4a wav flac ogg opus",
    "obj ply stl gltf glb fbx blend usd usdz abc exr hdr tif tiff psd",
  ].flatMap((group) => group.split(" ")),
);

/** Characters no file name may hold on Windows (which covers macOS too), and control characters. */
// eslint-disable-next-line no-control-regex
const UNSAFE = /[<>:"/\\|?*\u0000-\u001f\u007f]+/g;
/** Names Windows reserves, with or without an extension. */
/** Leaves room in a 255-byte file name for a ` (99)` copy number. */
const MAX_NAME_BYTES = 200;

/** Two host names of one site: the same name, with or without `www.`. */
function sameSite(a: string, b: string): boolean {
  const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");
  return bare(a) === bare(b);
}

/** A safe file name for `address`: its last path part, decoded, with its extension kept. */
export function linkedFileName(address: URL): string {
  let raw = address.pathname.split("/").filter(Boolean).pop() ?? "";
  try {
    raw = decodeURIComponent(raw);
  } catch {
    /* a stray % — keep it as it is */
  }
  const ext = path.extname(raw);
  let stem = raw
    .slice(0, raw.length - ext.length)
    .replace(UNSAFE, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[. ]+|[. ]+$/g, "");
  const safeExt = ext.replace(UNSAFE, "").toLowerCase();
  // Cut on a code point, within the bytes a file name may have.
  while (stem && Buffer.byteLength(stem + safeExt, "utf8") > MAX_NAME_BYTES) stem = [...stem].slice(0, -1).join("");
  // Windows keeps these names for devices, whatever the extension.
  return `${safeDeviceName(stem) || "file"}${safeExt}`;
}

/**
 * The files among `links`, in their order, each once: links on the page's own
 * site (`page`'s host, with or without `www.`) whose address ends in a file
 * extension. Another site's files are left out: a page links to many places,
 * and saving a page shouldn't fetch from all of them.
 */
function filesAmong(links: Iterable<{ target: URL; label: string }>, page: URL): LinkedFile[] {
  const found = new Map<string, LinkedFile>();
  for (const { target, label } of links) {
    if (target.protocol !== "http:" && target.protocol !== "https:") continue;
    if (!sameSite(target.hostname, page.hostname)) continue;
    const ext = path.posix.extname(target.pathname).slice(1).toLowerCase();
    if (!FILE_EXTENSIONS.has(ext)) continue;
    target.hash = "";
    const known = found.get(target.href);
    if (known) {
      // An icon often links to the same file as the words beside it: keep the words.
      if (!known.label && label) known.label = label;
      continue;
    }
    if (found.size >= MAX_LINKED_FILES) continue;
    found.set(target.href, { url: target.href, name: linkedFileName(target), label });
  }
  return [...found.values()];
}

/** The files `html` links to (see `filesAmong`), relative links read from `pageUrl` or the page's `<base>`. */
export function findLinkedFiles(html: string, pageUrl: string): LinkedFile[] {
  const page = new URL(pageUrl);
  // Only the links are read: without the scripts, styles and inline pictures
  // that are most of a heavy page, and whose parsing would hold up the form.
  const { document } = parseHTML(slimHtml(html));
  // A page may set where its relative links start from.
  let base = page;
  try {
    const declared = document.querySelector("base[href]")?.getAttribute("href");
    if (declared) base = new URL(declared, page);
  } catch {
    /* an unusable <base>: the page's own address stands */
  }
  const links: { target: URL; label: string }[] = [];
  for (const anchor of document.querySelectorAll("a[href]")) {
    try {
      const target = new URL(anchor.getAttribute("href") ?? "", base);
      links.push({ target, label: (anchor.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80) });
    } catch {
      /* not an address */
    }
  }
  return filesAmong(links, page);
}

/** The files a Markdown file links to (see `filesAmong`), relative links read from `fileUrl`, the file's own address. */
export function findLinkedFilesInMarkdown(markdown: string, fileUrl: string): LinkedFile[] {
  const links = markdownLinks(markdown, fileUrl).map((address) => ({ target: new URL(address), label: "" }));
  return filesAmong(links, new URL(fileUrl));
}

/**
 * Read `url` and list the files it links to: a web page's (see
 * `findLinkedFiles`) or a Markdown file's. A plain text file has no links to
 * read. Rejects when the link is neither.
 */
export async function loadLinkedFiles(url: string, options: { signal?: AbortSignal } = {}): Promise<LinkedFile[]> {
  const response = await safeFetch(url, {
    signal: options.signal,
    accept: ["text/html", "application/xhtml+xml"],
    acceptAlso: TEXT_TYPES,
  });
  const text = decodeHtml(response.body, response.contentType);
  const type = response.contentType.split(";")[0].trim().toLowerCase();
  if (!TEXT_TYPES.includes(type)) return findLinkedFiles(text, response.url);
  return isMarkdownFile(type, response.url) ? findLinkedFilesInMarkdown(text, response.url) : [];
}

/** How a file is named in a list to pick from: its link's text when that says more than the name. */
export function linkedFileTitle(file: LinkedFile): string {
  const label = file.label && file.label.toLowerCase() !== file.name.toLowerCase() ? file.label : "";
  return label ? `${file.name} — ${label}` : file.name;
}

export type LinkedFilesProgress = { index: number; total: number; name: string };

type SaveOptions = {
  signal?: AbortSignal;
  /** Collects the files as they are saved, so a caller can take back exactly those. */
  written?: string[];
  /** Called with each file as it is saved. */
  onWritten?: (file: string) => void;
  onProgress?: (progress: LinkedFilesProgress) => void;
};

/** `name`, or `name (2)`, `(3)`… when a file of this run already has it. */
function freeName(name: string, taken: Set<string>): string {
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? name : `${stem} (${n})${ext}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/**
 * Download `files` into `dir`, one after another, through the guarded reader
 * (so never from the local network). Returns each saved file's name by its
 * address, and why the others weren't saved: one that fails, is too large or
 * answers with a web page (a login, an error) stays a link to the web. A stop
 * rejects; what was saved by then is in `written`.
 */
export async function saveLinkedFiles(
  files: LinkedFile[],
  dir: string,
  options: SaveOptions = {},
): Promise<{ saved: Map<string, string>; failed: { name: string; reason: string }[] }> {
  const saved = new Map<string, string>();
  const failed: { name: string; reason: string }[] = [];
  let left = MAX_LINKED_TOTAL_BYTES;
  fs.mkdirSync(dir, { recursive: true });
  // What is in the folder already (a note's images) keeps its name: a file of the same name gets ` (2)`.
  const taken = new Set(fs.readdirSync(dir).map((name) => name.toLowerCase()));
  for (const [index, file] of files.entries()) {
    if (options.signal?.aborted) throw new AbortError();
    if (left <= 0) {
      failed.push({ name: file.name, reason: "The page's files add up to more than is saved for one page." });
      continue;
    }
    const name = freeName(file.name, taken);
    taken.add(name.toLowerCase());
    options.onProgress?.({ index: index + 1, total: files.length, name });
    try {
      const { bytes } = await safeDownload(file.url, path.join(dir, name), {
        signal: options.signal,
        maxBytes: Math.min(MAX_LINKED_FILE_BYTES, left),
        refuse: ["text/html", "application/xhtml+xml"],
      });
      left -= bytes;
      options.written?.push(path.join(dir, name));
      options.onWritten?.(path.resolve(dir, name));
      saved.set(file.url, name);
    } catch (error) {
      if (options.signal?.aborted) throw new AbortError();
      failed.push({ name: file.name, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  return { saved, failed };
}

/** A page that was just saved, for its linked files to go beside. */
export type SavedPage = {
  filePath: string;
  /** The page is a Markdown note: its links to the saved files are pointed at the copies. */
  markdown: boolean;
  /** The folder the save already made for the note's images, to share; `files` are what it put there. */
  assets?: { dir: string; name: string; files: string[] };
};

export type LinkedFilesResult = {
  saved: number;
  total: number;
  /** Why the others weren't saved. */
  failed: { name: string; reason: string }[];
  /** Where the files are, when any was saved. */
  dir?: string;
  /** Why the page's files couldn't be listed, when they had to be looked for and that failed. */
  unlisted?: string;
};

/** An address as a Markdown link carries it, to match a link in a note against a saved file. */
function linkKey(address: string): string {
  try {
    const url = new URL(address);
    url.hash = "";
    return url.href.replace(/\(/g, "%28").replace(/\)/g, "%29");
  } catch {
    return address;
  }
}

/** Text that is safe as a Markdown link's text, or beside one. */
const escapeLinkText = (text: string) => text.replace(/[\\`*_[\]<]/g, "\\$&");

function removeIfEmpty(folder: string): void {
  try {
    fs.rmdirSync(folder);
  } catch {
    /* something is in it, or it's already gone */
  }
}

/**
 * Save `files` beside the page that was just saved: into the `assets/<page
 * name>/` folder (the note's own, when its images are there already). In a
 * Markdown note, the links to the saved files then point at the copies, so
 * they open offline. Without `files`, the page at `pageUrl` is read for them
 * first, and all it links to are taken.
 *
 * Stop cancels the download as a whole: the files saved so far go, and with
 * them the page and what was saved for it. Nothing else is touched.
 */
export async function attachLinkedFiles(
  page: SavedPage,
  files: LinkedFile[] | undefined,
  options: Pick<SaveOptions, "signal" | "onProgress" | "onWritten"> & { pageUrl?: string } = {},
): Promise<LinkedFilesResult> {
  const folder = path.dirname(page.filePath);
  const written: string[] = [];
  let reserved: { dir: string; name: string } | undefined;
  const dropOwnFolders = () => {
    if (reserved) removeIfEmpty(reserved.dir);
    removeIfEmpty(path.join(folder, ASSETS_FOLDER));
  };
  let total = files?.length ?? 0;
  try {
    if (!files) {
      try {
        files = options.pageUrl ? await loadLinkedFiles(options.pageUrl, { signal: options.signal }) : [];
      } catch (error) {
        if (options.signal?.aborted) throw new AbortError();
        return { saved: 0, total: 0, failed: [], unlisted: error instanceof Error ? error.message : String(error) };
      }
      total = files.length;
    }
    if (files.length === 0) return { saved: 0, total: 0, failed: [] };
    if (!page.assets) {
      reserved = reserveAssetsDir(folder, path.basename(page.filePath, path.extname(page.filePath)));
    }
    const assets = page.assets ?? (reserved as { dir: string; name: string });
    const { saved, failed } = await saveLinkedFiles(files, assets.dir, { ...options, written });
    if (saved.size === 0) {
      // Nothing to keep: no empty folders left behind.
      dropOwnFolders();
      return { saved: 0, total: files.length, failed };
    }
    if (page.markdown) {
      const local = new Map(
        [...saved].map(([url, name]) => [linkKey(url), assetLink([ASSETS_FOLDER, assets.name, name])]),
      );
      const note = fs.readFileSync(page.filePath, "utf8");
      // By the address alone, whatever the link's text is (a picture that links to the paper has brackets
      // of its own) and however it is written: with a title, or apart from the text as `[paper]: …`.
      // Not inside code: an example that shows such a link is part of the article and stays as it was written.
      // Not in raw HTML either: notes apps (Obsidian) don't read a relative path there.
      const linked = new Set<string>();
      let pointed = rewriteLinkTargets(note, ({ address, html }) => {
        const copy = html ? undefined : local.get(linkKey(address));
        if (!copy) return undefined;
        linked.add(copy);
        // A link to a place in the file (`paper.pdf#page=7`) keeps pointing there.
        const place = address.includes("#") ? address.slice(address.indexOf("#")) : "";
        return `${copy}${place}`;
      });
      // A file the note has no link to: the page links it from outside the article (a sidebar,
      // a list of downloads the reader view leaves out). Listed at the end, or nothing in the
      // note would say that it was saved, or where.
      const unlinked = files
        .filter((file) => saved.has(file.url) && !linked.has(local.get(linkKey(file.url)) ?? ""))
        .map((file) => {
          const name = saved.get(file.url) as string;
          const label = file.label && file.label.toLowerCase() !== file.name.toLowerCase() ? file.label : "";
          return `- [${escapeLinkText(name)}](${local.get(linkKey(file.url))})${label ? ` — ${escapeLinkText(label)}` : ""}`;
        });
      if (unlinked.length > 0)
        pointed = `${pointed.replace(/\s+$/, "")}\n\n## Linked Files\n\n${unlinked.join("\n")}\n`;
      // Whole or not at all: after gigabytes of files the disk may be full, and the note is already saved.
      if (pointed !== note) replaceFile(page.filePath, pointed);
    }
    return { saved: saved.size, total: files.length, failed, dir: assets.dir };
  } catch (error) {
    for (const file of written) fs.rmSync(file, { force: true });
    if (!(error instanceof AbortError)) {
      // The disk gave out, or the folder couldn't be made: the page itself is saved and stays,
      // a note with its links still on the web (it is only ever replaced whole).
      dropOwnFolders();
      const reason = error instanceof Error ? error.message : String(error);
      return { saved: 0, total, failed: (files ?? []).map((file) => ({ name: file.name, reason })) };
    }
    fs.rmSync(page.filePath, { force: true });
    for (const file of page.assets?.files ?? []) fs.rmSync(file, { force: true });
    if (page.assets) removeIfEmpty(page.assets.dir);
    dropOwnFolders();
    throw error;
  }
}

/**
 * What a toast adds about the linked files: `4 linked files saved`, or `3 of 4
 * linked files saved` followed by the first one that wasn't and why (it stays
 * a link to the web); empty when none were asked for.
 */
export function linkedFilesNote(
  result:
    (Pick<LinkedFilesResult, "saved" | "total" | "unlisted"> & Partial<Pick<LinkedFilesResult, "failed">>) | undefined,
): string {
  if (result?.unlisted) return `linked files couldn't be listed (${result.unlisted})`;
  if (!result || result.total === 0) return "";
  const noun = `linked file${result.total === 1 ? "" : "s"}`;
  if (result.saved === result.total) return `${result.total} ${noun} saved`;
  const [first, ...others] = result.failed ?? [];
  const why = first
    ? ` · not saved: ${first.name} (${first.reason.replace(/\.$/, "")})${others.length ? ` and ${others.length} more` : ""}`
    : "";
  return `${result.saved} of ${result.total} ${noun} saved${why}`;
}
