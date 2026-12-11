import type { VersionedSpec } from "../storage/versioned";
import { runFile } from "../shell/run";

/** Finder's standard tags, in Finder's menu order. */
export const STANDARD_TAGS = ["Red", "Orange", "Yellow", "Green", "Blue", "Purple", "Gray"] as const;

const READ_SCRIPT = `ObjC.import("Foundation");
function run(argv) {
  const out = {};
  for (const p of argv) {
    const ref = Ref();
    $.NSURL.fileURLWithPath(p).getResourceValueForKeyError(ref, $.NSURLTagNamesKey, Ref());
    const v = ref[0];
    out[p] = v && !v.isNil() ? ObjC.deepUnwrap(v) : [];
  }
  return JSON.stringify(out);
}`;

const WRITE_SCRIPT = `ObjC.import("Foundation");
function run(argv) {
  const plan = JSON.parse(argv[0]);
  const failed = [];
  for (const p of Object.keys(plan)) {
    const ok = $.NSURL.fileURLWithPath(p).setResourceValueForKeyError($(plan[p]), $.NSURLTagNamesKey, Ref());
    if (!ok) failed.push(p);
  }
  return JSON.stringify(failed);
}`;

const JXA = (script: string, args: string[]) =>
  runFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", script, ...args], { timeoutMs: 30_000 }).then((r) =>
    r.stdout.trim(),
  );

/** Current Finder tags of each path. */
export async function readTags(paths: string[]): Promise<Record<string, string[]>> {
  if (paths.length === 0) return {};
  return JSON.parse(await JXA(READ_SCRIPT, paths)) as Record<string, string[]>;
}

/** Sets the exact tag list for each path. Returns the paths that couldn't be changed. */
export async function writeTags(plan: Record<string, string[]>): Promise<string[]> {
  if (Object.keys(plan).length === 0) return [];
  return JSON.parse(await JXA(WRITE_SCRIPT, [JSON.stringify(plan)])) as string[];
}

export type TagChange = { add?: string[]; remove?: string[]; replace?: string[] };

export function cleanTag(tag: string): string | undefined {
  const t = tag.replace(/[\n\r\t]/g, " ").trim();
  return t && t.length <= 255 ? t : undefined;
}

/** Applies a change to one tag list, keeping order and avoiding duplicates (case-insensitive, like Finder). */
export function applyTagChange(current: string[], change: TagChange): string[] {
  if (change.replace) return dedupe(change.replace.map(cleanTag).filter((t): t is string => Boolean(t)));
  const removed = new Set((change.remove ?? []).map((t) => t.toLowerCase()));
  const kept = current.filter((t) => !removed.has(t.toLowerCase()));
  return dedupe([...kept, ...(change.add ?? []).map(cleanTag).filter((t): t is string => Boolean(t))]);
}

function dedupe(tags: string[]): string[] {
  const seen = new Set<string>();
  return tags.filter((t) => (seen.has(t.toLowerCase()) ? false : (seen.add(t.toLowerCase()), true)));
}

/** Tags you used recently, for suggestions. */
export const recentTagsSpec: VersionedSpec<string[]> = {
  key: "recent-tags",
  version: 1,
  fallback: () => [],
  validate: (d) => (Array.isArray(d) ? d.filter((t): t is string => typeof t === "string").slice(0, 30) : undefined),
};
