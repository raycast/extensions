import { type FileKind, KIND_ORDER } from "../lib/kinds";
import { type Condition, runAdvancedSearch } from "../lib/search/query";
import { mb, MB, toolFolder } from "../lib/tools/common";

type Input = {
  /** Folder to search in, such as "~/Documents". */
  folder: string;
  /** Text the file name contains. */
  nameContains?: string;
  /** File extensions without the dot, comma separated, such as "pdf,docx". */
  extensions?: string;
  /** One of: Images, Video, Audio, PDFs, Documents, Spreadsheets, Presentations, Archives, Code, Installers, Fonts. */
  kind?: string;
  /** Only files larger than this many megabytes. */
  largerThanMB?: number;
  /** Only files not modified for this many days. */
  olderThanDays?: number;
  /** Only files modified within this many days. */
  newerThanDays?: number;
  /** Text inside the file (text files and PDFs). */
  contains?: string;
};

/** Finds files by name, kind, size, date and contents. Returns up to 50 matches. Changes nothing. */
export default async function tool(input: Input) {
  const c: Condition[] = [];
  if (input.nameContains) c.push({ field: "name", op: "contains", value: input.nameContains });
  if (input.extensions)
    c.push({
      field: "extension",
      values: input.extensions
        .split(/[\s,]+/)
        .filter(Boolean)
        .map((e) => e.replace(/^\./, "").toLowerCase()),
    });
  const kind = KIND_ORDER.find((k) => k.toLowerCase() === input.kind?.toLowerCase());
  if (kind) c.push({ field: "kind", values: [kind as FileKind] });
  if (input.largerThanMB) c.push({ field: "size", op: "gt", bytes: input.largerThanMB * MB });
  if (input.olderThanDays) c.push({ field: "modified", op: "older", days: input.olderThanDays });
  if (input.newerThanDays) c.push({ field: "modified", op: "within", days: input.newerThanDays });
  if (input.contains) c.push({ field: "content", op: "contains", value: input.contains });
  // With no conditions, list everything (any size).
  if (c.length === 0) c.push({ field: "size", op: "gt", bytes: -1 });
  const r = await runAdvancedSearch(
    { folders: [toolFolder(input.folder)], match: "all", conditions: c },
    { limit: 500 },
  );
  return {
    matches: r.hits.length,
    totalMB: mb(r.totalBytes),
    truncated: r.truncated,
    files: r.hits.slice(0, 50).map((h) => ({
      path: h.path,
      MB: mb(h.size),
      modified: new Date(h.mtimeMs).toISOString().slice(0, 10),
      match: h.detail,
    })),
  };
}
