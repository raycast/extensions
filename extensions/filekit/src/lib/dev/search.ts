import { createReadStream } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { looksBinary } from "../actions/paths";
import { walk } from "../scan/walk";
import { loadIgnore } from "./ignore";

export interface SearchOptions {
  regex?: boolean;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  maxResults?: number;
  maxFileBytes?: number;
  useGitignore?: boolean;
  signal?: AbortSignal;
  onFile?: (scanned: number) => void;
}

export interface SearchHit {
  path: string;
  line: number;
  column: number;
  preview: string;
}

export interface SearchResult {
  hits: SearchHit[];
  filesScanned: number;
  filesWithHits: number;
  truncated: boolean;
}

export function buildMatcher(
  query: string,
  options: Pick<SearchOptions, "regex" | "caseSensitive" | "wholeWord">,
): RegExp {
  let source = options.regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (options.wholeWord) source = `\\b(?:${source})\\b`;
  return new RegExp(source, options.caseSensitive ? "u" : "iu");
}

async function isTextFile(path: string): Promise<boolean> {
  const handle = await open(path, "r");
  try {
    const buf = Buffer.alloc(8192);
    const { bytesRead } = await handle.read(buf, 0, 8192, 0);
    return !looksBinary(buf.subarray(0, bytesRead));
  } finally {
    await handle.close();
  }
}

/** Collects the files to search: given files as-is, folders walked with .gitignore and built-in excludes. */
export async function filesToSearch(paths: string[], options: SearchOptions = {}): Promise<string[]> {
  const out: string[] = [];
  for (const p of paths) {
    const info = await lstat(p).catch(() => undefined);
    if (!info) continue;
    if (!info.isDirectory()) {
      out.push(p);
      continue;
    }
    const ignore = await loadIgnore(p, options.useGitignore !== false);
    const skip = new Set<string>();
    for await (const e of walk(p, { signal: options.signal, maxEntries: 100_000 })) {
      const parent = e.rel.includes("/") ? e.rel.slice(0, e.rel.lastIndexOf("/")) : "";
      if ([...skip].some((s) => parent === s || parent.startsWith(`${s}/`))) continue;
      if (ignore.ignores(e.rel, e.isDir)) {
        if (e.isDir) skip.add(e.rel);
        continue;
      }
      if (!e.isDir && !e.isLink) out.push(join(p, e.rel));
    }
  }
  return out;
}

/** Streams each text file line by line and reports matching lines. Binary and very large files are skipped. */
export async function searchFiles(paths: string[], query: string, options: SearchOptions = {}): Promise<SearchResult> {
  const matcher = buildMatcher(query, options);
  const maxResults = options.maxResults ?? 1000;
  const maxBytes = options.maxFileBytes ?? 10 * 1024 * 1024;
  const files = await filesToSearch(paths, options);
  const hits: SearchHit[] = [];
  let scanned = 0;
  let withHits = 0;
  for (const path of files) {
    if (options.signal?.aborted) throw new Error("Cancelled");
    const info = await lstat(path).catch(() => undefined);
    if (!info || info.size > maxBytes || info.size === 0) continue;
    if (!(await isTextFile(path).catch(() => false))) continue;
    scanned += 1;
    options.onFile?.(scanned);
    let lineNo = 0;
    let found = false;
    const rl = createInterface({ input: createReadStream(path, { encoding: "utf8" }), crlfDelay: Infinity });
    for await (const line of rl) {
      lineNo += 1;
      const m = matcher.exec(line);
      if (m) {
        found = true;
        const start = Math.max(0, m.index - 40);
        hits.push({
          path,
          line: lineNo,
          column: m.index + 1,
          preview: `${start > 0 ? "…" : ""}${line.slice(start, start + 160).trim()}`,
        });
        if (hits.length >= maxResults) {
          rl.close();
          return { hits, filesScanned: scanned, filesWithHits: withHits + 1, truncated: true };
        }
      }
    }
    if (found) withHits += 1;
  }
  return { hits, filesScanned: scanned, filesWithHits: withHits, truncated: false };
}
