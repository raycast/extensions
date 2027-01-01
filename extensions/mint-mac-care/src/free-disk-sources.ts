// Free Disk by source (Yukun, 2026-12-30: "具体到它的 Codex 或者是某一个编程工具能拿回多少空间，我们是不是有相应的 granularity？"):
// Optimizable by whose files they are, Safe to clean by the tool that makes them again. A source is its bucket's own
// section with the other rows left out, so ticks, ↵, the question before a delete, Mint's session and Choose Items…
// work on it as they do on the bucket. Pure, so the tests call what the command lists.

import { homedir } from "node:os";
import { ownerNames } from "./free-disk-icons";
import type { Section } from "./free-disk-list";
import { agentPart } from "./agents-model";
import { agentOf, sourceOf, sourceTitle } from "./mint-model";
import { chipOf } from "./mint-panes";
import type { BucketKey, Entry } from "./mint-panes";

export type Source = { key: string; title: string };

/** The buckets listed by source. Yours and Keep stay one row each: they are chosen item by item. */
export const SPLIT: BucketKey[] = ["optimizable", "safeToClean"];
/** Sources listed under a bucket; the smaller ones share one row, so every byte of the bucket is in a row. */
export const SOURCES_MOST = 6;
const REST: Source = { key: "rest", title: "Everything else" };
/** A source smaller than this, and under a hundredth of its bucket, is part of the rest. */
const SMALL_BYTES = 50_000_000;

/** What a bucket's own row is called above its sources, and what its section says (drafts for Yukun, 2026-12-30). */
export const WHOLE: Partial<Record<BucketKey, string>> = { optimizable: "Everything", safeToClean: "All tools" };
export const SECTION_NOTES: Partial<Record<BucketKey, string>> = {
  optimizable: "Smaller, nothing deleted",
  safeToClean: "Made again when needed",
};

/** The tools whose files are known by where they are, under the home folder. */
const TOOLS: Array<[string, RegExp]> = [
  ["node_modules", /(^|\/)node_modules$/],
  [
    "Xcode",
    /SimulatorRuntime|^Library\/Developer\/|(^|\/)DerivedData(\/|$)|^Library\/Caches\/(com\.apple\.dt\.|org\.swift\.swiftpm)|^Library\/org\.swift\.swiftpm/,
  ],
  ["npm", /^\.npm(\/|$)/],
  ["pnpm", /^(Library\/(Caches\/)?pnpm|\.local\/share\/pnpm|\.pnpm-store)(\/|$)/],
  ["Yarn", /^(\.yarn|Library\/Caches\/Yarn|\.cache\/yarn)(\/|$)/],
  ["Bun", /^\.bun(\/|$)/],
  ["Playwright", /^Library\/Caches\/ms-playwright/],
  ["Puppeteer", /^\.cache\/puppeteer(\/|$)/],
  ["Homebrew", /^Library\/Caches\/Homebrew(\/|$)/],
  ["pip", /^(Library\/Caches|\.cache)\/pip(\/|$)/],
  ["uv", /^(Library\/Caches|\.cache)\/uv(\/|$)/],
  ["Cargo", /^\.cargo(\/|$)/],
  ["Gradle", /^\.gradle(\/|$)/],
  ["Maven", /^\.m2(\/|$)/],
  ["CocoaPods", /^(Library\/Caches\/CocoaPods|\.cocoapods)(\/|$)/],
  ["Go", /^(go\/pkg|Library\/Caches\/go-build)(\/|$)/],
  ["Tart", /^\.tart(\/|$)/],
  ["Build output", /\/(build|dist|target|out|\.next|\.build)$/],
];

/** Mint's names carry their note after a dash or a dot ("npm cache · …"): the name alone says what it is. */
export function shortName(title: string): string {
  return title.split(/ [—·] /)[0].trim();
}

/**
 * Where a row's space comes back, as `nameOf` calls it. Copies of one file give theirs back where they are, not where
 * the file they share with is (2026-12-30: 3.3 GB of copies in project folders read "Gemini CLI", whose folder held the
 * one that stays); copies in several places go by the place that gives the most, so a row is never in two sources.
 */
function whereItComesBack(entry: Entry, nameOf: (path: string) => string): string {
  if (!entry.copies?.length) return nameOf(entry.path);
  const given = new Map<string, number>();
  for (const copy of entry.copies) {
    const name = nameOf(copy.path);
    given.set(name, (given.get(name) ?? 0) + Math.max(0, copy.estimatedSavingBytes));
  }
  return [...given].reduce((most, next) => (next[1] > most[1] ? next : most))[0];
}

function findSource(key: BucketKey, entry: Entry, home: string): Source {
  if (key === "optimizable") {
    const source = whereItComesBack(entry, (path) => sourceOf(path, home));
    const title = source === "files" ? "Your files" : source === "apps" ? "Other apps" : sourceTitle(source);
    return { key: source, title };
  }
  const named = (title: string): Source => ({ key: title, title });
  if (agentOf(entry.path, home)) return named(sourceTitle(sourceOf(entry.path, home)));
  const under = entry.path.startsWith(`${home}/`) ? entry.path.slice(home.length + 1) : entry.path;
  const tool = TOOLS.find(([, where]) => where.test(under));
  if (tool) return named(tool[0]);
  const owner = ownerNames(entry)?.[0];
  if (owner && owner !== "Finder") return named(owner);
  return /^(\/private)?\/tmp\//.test(entry.path) ? named("Temporary files") : named(chipOf(key, entry, home));
}

/** Each entry's source, found once: a render of 9,770 rows looks nothing up again. It goes with the entry. */
const found = new WeakMap<Entry, Source>();
export function sourceFor(key: BucketKey, entry: Entry, home = homedir()): Source {
  let source = found.get(entry);
  if (!source) {
    source = findSource(key, entry, home);
    found.set(entry, source);
  }
  return source;
}

/** `section` with only the rows `keep` names, its figures from those rows. */
function narrowed(section: Section, source: Source, rows: Section["rows"]): Section {
  const chosen = rows.filter((row) => row.ticked);
  return {
    ...section,
    title: source.title,
    source,
    rows,
    bytes: rows.reduce((sum, row) => sum + row.entry.bytes, 0),
    ticked: chosen.length,
    tickedBytes: chosen.reduce((sum, row) => sum + row.entry.bytes, 0),
  };
}

/** What stands last whatever its size: it is what the named ones leave. */
const LAST = ["apps", "tmp", REST.key];

/**
 * A bucket's sources, largest first, each its own section; none when it has one source alone (its own row says it all).
 * They add up to the bucket.
 */
export function sourceSections(section: Section, home = homedir()): Section[] {
  if (!SPLIT.includes(section.key) || section.state !== "rows") return [];
  const groups = new Map<string, { source: Source; rows: Section["rows"]; bytes: number }>();
  for (const row of section.rows) {
    const source = sourceFor(section.key, row.entry, home);
    const group = groups.get(source.key) ?? { source, rows: [], bytes: 0 };
    group.rows.push(row);
    group.bytes += row.entry.bytes;
    groups.set(source.key, group);
  }
  if (groups.size < 2) return [];
  const all = [...groups.values()].sort((a, b) => b.bytes - a.bytes || a.source.title.localeCompare(b.source.title));
  const small = (bytes: number) => bytes < SMALL_BYTES && bytes < section.bytes / 100;
  const kept = all.filter(
    (group, index) => index < (all.length > SOURCES_MOST ? SOURCES_MOST - 1 : SOURCES_MOST) && !small(group.bytes),
  );
  const left = all.filter((group) => !kept.includes(group));
  // One small source keeps its own name.
  const rest = left.length > 1 ? [{ source: REST, rows: left.flatMap((group) => group.rows), bytes: 0 }] : left;
  const last = (key: string) => LAST.indexOf(key);
  return [...kept, ...rest]
    .sort((a, b) => last(a.source.key) - last(b.source.key))
    .map((group) => narrowed(section, group.source, group.rows));
}

/** A source's place in the list: its bucket's id for the bucket itself, so a launch on a bucket still selects it. */
export function rowID(section: Pick<Section, "key" | "source">): string {
  return section.source ? `${section.key}:${section.source.key}` : section.key;
}

/** The source `pushed` was, as its bucket is listed now; undefined when it has none of its rows left. */
export function sourceNow(section: Section, source: Source, home = homedir()): Section | undefined {
  return sourceSections(section, home).find((candidate) => candidate.source?.key === source.key);
}

// ---------------------------------------------------------------------------
// Inside one source: its parts, each ticked or left out whole ("有没有进一步的 granularity 让他选择 optimize？").
// ---------------------------------------------------------------------------

/** Parts listed for a source; the rest share a row. */
export const PARTS_MOST = 12;

/** "com.tinyspeck.slackmacgap" says nothing; "Slack" does. A bundle id goes by its last word. */
function appFolder(name: string): string {
  if (!/^[a-z]{2,}\.[^/ ]+\./i.test(name)) return name;
  const last = name.split(".").pop()!;
  return last.charAt(0).toUpperCase() + last.slice(1);
}

/** What a file is part of within its source: an agent's own parts, an app's folder, a folder of the home folder. */
const partNames = new WeakMap<Entry, string>();
export function partFor(entry: Entry, home = homedir()): string {
  const known = partNames.get(entry) ?? whereItComesBack(entry, (path) => findPart(path, home));
  partNames.set(entry, known);
  return known;
}
function findPart(path: string, home: string): string {
  const agent = agentPart(path, home);
  if (agent) return agent;
  if (!path.startsWith(`${home}/`)) return "Outside your home folder";
  const names = path.slice(home.length + 1).split("/");
  if (names[0] === "Library")
    return names.length > 3 ? appFolder(names[2]) : names.length > 2 ? appFolder(names[1]) : "Library";
  return names.length > 1 ? names[0] : "Home folder";
}

export type SourcePart = { title: string; rows: Section["rows"]; bytes: number; ticked: number; tickedBytes: number };

/** A section's parts, largest first, adding up to it. */
export function partsOfSource(section: Section, home = homedir()): SourcePart[] {
  const groups = new Map<string, Section["rows"]>();
  for (const row of section.rows) {
    const title = section.key === "optimizable" ? partFor(row.entry, home) : shortName(row.entry.title);
    const group = groups.get(title);
    if (group) group.push(row);
    else groups.set(title, [row]);
  }
  const part = (title: string, rows: Section["rows"]): SourcePart => {
    const { bytes, ticked, tickedBytes } = narrowed(section, { key: title, title }, rows);
    return { title, rows, bytes, ticked, tickedBytes };
  };
  const all = [...groups]
    .map(([title, rows]) => part(title, rows))
    .sort((a, b) => b.bytes - a.bytes || a.title.localeCompare(b.title));
  if (all.length <= PARTS_MOST) return all;
  const left = all.slice(PARTS_MOST - 1);
  return [
    ...all.slice(0, PARTS_MOST - 1),
    part(
      REST.title,
      left.flatMap((group) => group.rows),
    ),
  ];
}

/** The same owner's rows in the other buckets: Codex's files to optimize, then what it makes again, then what is yours. */
export function sameOwner(sections: Section[], section: Section, home = homedir()): Section[] {
  const owner = section.source?.title;
  if (!owner || !section.source!.key.startsWith("agent:")) return [];
  return sections.flatMap((bucket) => {
    if (bucket.key === section.key || bucket.key === "keep" || bucket.state !== "rows") return [];
    const rows = bucket.rows.filter(
      (row) => agentOf(row.entry.path, home) && sourceTitle(sourceOf(row.entry.path, home)) === owner,
    );
    return rows.length ? [narrowed(bucket, { key: owner, title: owner }, rows)] : [];
  });
}
