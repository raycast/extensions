import { homedir } from "node:os";
import { expandHome } from "../finder/context";
import { type FileKind } from "../kinds";
import { runFile } from "../shell/run";

/** Spotlight content types for FileKit kinds. */
export const KIND_TYPES: Partial<Record<FileKind, string>> = {
  Images: "public.image",
  Audio: "public.audio",
  Video: "public.movie",
  PDFs: "com.adobe.pdf",
  Archives: "public.archive",
  Code: "public.source-code",
  Presentations: "public.presentation",
  Spreadsheets: "public.spreadsheet",
  Fonts: "public.font",
  Documents: "public.text",
};

const KIND_ALIASES: Record<string, FileKind> = {
  image: "Images",
  images: "Images",
  photo: "Images",
  audio: "Audio",
  music: "Audio",
  video: "Video",
  movie: "Video",
  pdf: "PDFs",
  archive: "Archives",
  zip: "Archives",
  code: "Code",
  presentation: "Presentations",
  spreadsheet: "Spreadsheets",
  font: "Fonts",
  document: "Documents",
  text: "Documents",
};

export interface SpotlightQuery {
  text: string;
  tags: string[];
  kinds: FileKind[];
  extensions: string[];
  scope: string;
  /** Also match inside file contents. */
  contents: boolean;
  modifiedWithinDays?: number;
}

/**
 * Parses search text with tokens: tag:Red, kind:image, ext:pdf, in:~/Documents, days:7, contents:yes.
 * Everything else is the name (or content) to look for. Quoted values may contain spaces: tag:"Work Stuff".
 */
export function parseSearch(input: string, defaultScope: string = homedir()): SpotlightQuery {
  const q: SpotlightQuery = { text: "", tags: [], kinds: [], extensions: [], scope: defaultScope, contents: false };
  const words: string[] = [];
  for (const m of input.matchAll(/(\w+):"([^"]*)"|(\w+):(\S+)|"([^"]*)"|(\S+)/g)) {
    const key = (m[1] ?? m[3])?.toLowerCase();
    const value = m[2] ?? m[4];
    if (key && value !== undefined) {
      if (key === "tag") q.tags.push(value);
      else if (key === "kind" && KIND_ALIASES[value.toLowerCase()]) q.kinds.push(KIND_ALIASES[value.toLowerCase()]);
      else if (key === "ext") q.extensions.push(value.replace(/^\./, "").toLowerCase());
      else if (key === "in") q.scope = expandHome(value);
      else if (key === "days" && Number(value) > 0) q.modifiedWithinDays = Number(value);
      else if (key === "contents") q.contents = /^(y|yes|true|1)$/i.test(value);
      else words.push(`${key}:${value}`);
      continue;
    }
    words.push(m[5] ?? m[6]);
  }
  q.text = words.join(" ").trim();
  return q;
}

function quote(value: string): string {
  return `"${value.replace(/["\\*]/g, "")}"`;
}

/** Builds an mdfind query. Values are stripped of quotes, backslashes and wildcards. */
export function buildSpotlightQuery(q: SpotlightQuery): string | undefined {
  const parts: string[] = [];
  if (q.text) {
    const t = q.text.replace(/["\\*]/g, "");
    parts.push(
      q.contents ? `(kMDItemFSName == "*${t}*"cd || kMDItemTextContent == "*${t}*"cd)` : `kMDItemFSName == "*${t}*"cd`,
    );
  }
  for (const tag of q.tags) parts.push(`kMDItemUserTags == ${quote(tag)}c`);
  if (q.kinds.length)
    parts.push(
      `(${q.kinds.map((k) => `kMDItemContentTypeTree == ${quote(KIND_TYPES[k] ?? "public.data")}`).join(" || ")})`,
    );
  if (q.extensions.length)
    parts.push(`(${q.extensions.map((e) => `kMDItemFSName == "*.${e.replace(/[^a-z0-9]/gi, "")}"c`).join(" || ")})`);
  if (q.modifiedWithinDays)
    parts.push(`kMDItemFSContentChangeDate >= $time.today(-${Math.floor(q.modifiedWithinDays)})`);
  return parts.length ? parts.join(" && ") : undefined;
}

export async function spotlightSearch(q: SpotlightQuery, limit = 200, signal?: AbortSignal): Promise<string[]> {
  const query = buildSpotlightQuery(q);
  if (!query) return [];
  const { stdout } = await runFile("/usr/bin/mdfind", ["-onlyin", q.scope, query], {
    timeoutMs: 15_000,
    signal,
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout
    .split("\n")
    .filter((p) => p.startsWith("/") && !p.includes("/Library/Caches/"))
    .slice(0, limit);
}

/** Every file in `scope` that has the tag (Spotlight). */
export function filesWithTag(tag: string, scope: string = homedir()): Promise<string[]> {
  return spotlightSearch({ text: "", tags: [tag], kinds: [], extensions: [], scope, contents: false }, 1000);
}
