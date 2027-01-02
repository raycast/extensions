import { basename, dirname, join } from "node:path";
import { candidateName, nameKey } from "../filesystem/names";
import { type ScanEntry } from "../scan/walk";
import { kindOf } from "../kinds";
import { extensionOf } from "../filesystem/names";
import { validateFileName } from "../validation/filename";
import type { OrganizePlanEntry, OrganizeRule } from "./types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

export const DESTINATION_TOKENS = "{kind} {ext} {EXT} {yyyy} {mm} {mon} {yyyy-mm} {size} {match:1} {parent}";

export function sizeBucket(bytes: number): string {
  if (bytes < 1e6) return "Small";
  if (bytes < 100e6) return "Medium";
  return "Large";
}

/**
 * Renders a destination template for one file. Returns the relative folder path, or an error.
 * Every segment is a valid folder name; "..", absolute paths and empty segments are refused.
 */
export function renderDestination(
  template: string,
  entry: Pick<ScanEntry, "name" | "path" | "size" | "mtimeMs" | "birthtimeMs">,
  rule: Pick<OrganizeRule, "dateSource" | "filter">,
): { ok: true; rel: string } | { ok: false; reason: string } {
  const date = new Date(rule.dateSource === "created" ? entry.birthtimeMs : entry.mtimeMs);
  const ext = extensionOf(entry.name);
  let match: RegExpExecArray | null = null;
  if (rule.filter.namePattern) {
    try {
      match = new RegExp(rule.filter.namePattern, "iu").exec(entry.name);
    } catch {
      match = null;
    }
  }
  const values: Record<string, string> = {
    kind: kindOf(entry.name),
    ext: ext || "no extension",
    EXT: ext ? ext.toUpperCase() : "No Extension",
    yyyy: String(date.getFullYear()),
    mm: pad(date.getMonth() + 1),
    mon: MONTHS[date.getMonth()],
    "yyyy-mm": `${date.getFullYear()}-${pad(date.getMonth() + 1)}`,
    size: sizeBucket(entry.size),
    parent: basename(dirname(entry.path)),
  };
  const rendered = template.replace(
    /\{(kind|ext|EXT|yyyy|mm|mon|yyyy-mm|size|parent|match:(\d))\}/g,
    (_, key: string, group?: string) => (group !== undefined ? (match?.[Number(group)] ?? "Unmatched") : values[key]),
  );
  if (rendered.startsWith("/") || rendered.includes("\\"))
    return { ok: false, reason: "The destination must be a relative folder" };
  const segments = rendered
    .split("/")
    .map((s) => s.trim())
    .filter((s) => s !== "" && s !== ".");
  if (segments.length > 8) return { ok: false, reason: "The destination is nested too deeply" };
  for (const segment of segments) {
    if (segment === "..") return { ok: false, reason: "The destination can't go up a folder" };
    const check = validateFileName(segment);
    if (!check.ok) return { ok: false, reason: `“${segment}”: ${check.reason}` };
  }
  return { ok: true, rel: segments.map((s) => s.normalize("NFC")).join("/") };
}

/** Reads a folder's current names; undefined when the folder doesn't exist yet. */
export type ListDir = (dir: string) => Promise<string[] | undefined>;

/**
 * Plans an organize run. Files already in their destination are "in-place" (so a second run does
 * nothing). Name clashes with existing files or other planned moves get "name 2.ext"-style names.
 * Nothing on disk changes.
 */
export async function planOrganize(
  root: string,
  entries: ScanEntry[],
  rule: OrganizeRule,
  listDir: ListDir,
): Promise<OrganizePlanEntry[]> {
  const taken = new Map<string, Set<string>>();
  const namesIn = async (dir: string) => {
    let set = taken.get(dir);
    if (!set) {
      set = new Set((await listDir(dir))?.map(nameKey) ?? []);
      taken.set(dir, set);
    }
    return set;
  };
  const plan: OrganizePlanEntry[] = [];
  for (const entry of entries) {
    const dest = renderDestination(rule.destination, entry, rule);
    if (!dest.ok) {
      plan.push({
        from: entry.path,
        toDir: dirname(entry.path),
        toRel: "",
        toName: entry.name,
        status: "error",
        reason: dest.reason,
        size: entry.size,
      });
      continue;
    }
    const toDir = dest.rel ? join(root, dest.rel) : root;
    if (toDir === dirname(entry.path)) {
      plan.push({ from: entry.path, toDir, toRel: dest.rel, toName: entry.name, status: "in-place", size: entry.size });
      continue;
    }
    if (entry.isDir && (toDir === entry.path || toDir.startsWith(`${entry.path}/`))) {
      plan.push({
        from: entry.path,
        toDir,
        toRel: dest.rel,
        toName: entry.name,
        status: "error",
        reason: "A folder can't move into itself",
        size: entry.size,
      });
      continue;
    }
    const names = await namesIn(toDir);
    let n = 1;
    let name = entry.name;
    while (names.has(nameKey(name))) {
      n += 1;
      name = candidateName(entry.name, n, entry.isDir);
      if (n > 999) break;
    }
    names.add(nameKey(name));
    plan.push({
      from: entry.path,
      toDir,
      toRel: dest.rel,
      toName: name,
      status: n > 1 ? "rename" : "move",
      size: entry.size,
    });
  }
  return plan;
}

export function summarizeOrganize(plan: OrganizePlanEntry[]) {
  const moving = plan.filter((p) => p.status === "move" || p.status === "rename");
  return {
    moving: moving.length,
    renamed: plan.filter((p) => p.status === "rename").length,
    inPlace: plan.filter((p) => p.status === "in-place").length,
    errors: plan.filter((p) => p.status === "error").length,
    folders: new Set(moving.map((p) => p.toRel)).size,
    bytes: moving.reduce((a, p) => a + p.size, 0),
  };
}
