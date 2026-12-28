// Free Disk and Mac Status as an opening draws them, without React (Codex review 12-03, round 5). The views import
// @raycast/api and JSX, so node cannot load them; these helpers take each `const` of a view's body out of its real
// source, strip its types, and evaluate it in the order the view declares it, with React's state and Mint's answers as
// the scope. What the test asserts is what the view's own expressions list, never a copy of them.
import { stripTypeScriptTypes } from "node:module";
import { evaluate, viewSource } from "./source-expression.mts";
import { mintScannedSince } from "../src/recent-answer.ts";
import type { DiskScan, OptimizePresent, OptimizeScan } from "../src/mint-panes.ts";
import type { DiskRun, DiskClean } from "../src/disk-run.ts";

export const scanView = viewSource("mint-scan.tsx");
export const statusView = viewSource("mint-status.tsx");
/** Where each view's body starts: its `const`s are the first after it. */
export const FREE_DISK_BODY = scanView.indexOf("function FreeDisk(");
export const MAC_STATUS_BODY = statusView.indexOf("function MacStatus(");

/** TypeScript to JavaScript, for one expression or one function's text. */
export function js(code: string): string {
  return stripTypeScriptTypes(code).trim();
}

/**
 * Where the code that starts at `start` ends: at the first `;` (or the `close` bracket) outside every bracket, string,
 * template literal and comment. Comments are skipped whole (the views' comments say "Mint's", whose apostrophe
 * `valueAfter` reads as a string).
 */
function codeEnd(src: string, start: number, close?: string): number {
  let depth = 0;
  for (let index = start; index < src.length; index++) {
    const char = src[index];
    const next = src[index + 1];
    if (char === "/" && next === "/") {
      index = src.indexOf("\n", index);
      if (index < 0) return src.length;
      continue;
    }
    if (char === "/" && next === "*") {
      index = src.indexOf("*/", index + 2) + 1;
      continue;
    }
    if (char === '"' || char === "'") {
      for (index += 1; src[index] !== char; index++) if (src[index] === "\\") index += 1;
      continue;
    }
    if (char === "`") {
      for (index += 1; src[index] !== "`"; index++) {
        if (src[index] === "\\") index += 1;
        else if (src[index] === "$" && src[index + 1] === "{") index = codeEnd(src, index + 2, "}");
      }
      continue;
    }
    if ("([{".includes(char)) depth += 1;
    else if (")]}".includes(char)) {
      if (depth === 0 && char === close) return index;
      depth -= 1;
    } else if (char === ";" && depth === 0 && close === undefined) return index;
  }
  return src.length;
}

/** The expression a view's `const name = …;` holds (the first after `from`), types stripped; undefined when none. */
export function constExpression(src: string, name: string, from: number): string | undefined {
  const declaration = new RegExp(`\\n\\s*const ${name}(?=[\\s:=])`, "g");
  declaration.lastIndex = from;
  const match = declaration.exec(src);
  if (!match) return undefined;
  // The `=` that assigns it: the first one after the name (a type before it holds none).
  const assign = src.indexOf("=", match.index + match[0].length);
  return js(`(${src.slice(assign + 1, codeEnd(src, assign + 1))})`);
}

/**
 * What a view reads of Mint's files beside the scope a test gives it (2026-12-22): Mint's last Scan within its day and
 * no older Scan to show, unless the scope says otherwise; when Mint last scanned is the scope's own menu bar.
 */
const withFiles = (scope: Record<string, unknown>): Record<string, unknown> => ({
  savedPastItsDay: () => false,
  pastItsDay: false,
  readOlderScan: () => undefined,
  older: undefined,
  savedRows: true,
  keptKey: "free-disk:2",
  mintScannedSince,
  restored: undefined,
  useMemo,
  ...scope,
  lastMintScan: () => scope.menuBar,
});

/**
 * Evaluates the view's `const`s named in `names`, in that order, each with the scope and the ones before it. A name the
 * view does not declare is left out: a later expression that needs it throws.
 */
export function render(src: string, from: number, names: string[], scope: Record<string, unknown>) {
  const values: Record<string, unknown> = withFiles(scope);
  for (const name of names) {
    const expression = constExpression(src, name, from);
    if (expression !== undefined) values[name] = evaluate(expression, values);
  }
  return values;
}

/** An arrow function the view declares (`const name = (…) => { … }`), as a function of `scope`'s names. */
export function viewFunction<F>(src: string, name: string, scope: Record<string, unknown>, from = 0): F {
  const expression = constExpression(src, name, from);
  if (!expression) throw new Error(`no const ${name} in the view`);
  return evaluate<F>(expression, scope);
}

/** The first value of a view's `const [name] = useState(() => …)` (the first after `from`), evaluated with `scope`. */
export function stateInitial<T>(src: string, name: string, scope: Record<string, unknown>, from = 0): T {
  const declaration = new RegExp(`\\n\\s*const \\[${name}(?:,\\s*\\w+)?\\] = useState(?:<[^>]*>)?\\(`, "g");
  declaration.lastIndex = from;
  const match = declaration.exec(src);
  if (!match) throw new Error(`no useState for ${name} in the view`);
  const start = match.index + match[0].length;
  // Prettier leaves a comma after a long argument.
  const initializer = src.slice(start, codeEnd(src, start, ")")).replace(/,\s*$/, "");
  return evaluate<() => T>(js(`(${initializer})`), withFiles(scope))();
}

/** What `useMemo` gives in one render: its callback's value. */
export const useMemo = <T,>(make: () => T) => make();

/** Free Disk's render, from Mint's answers to the sections it lists and the session ↵ sends. */
export const FREE_DISK_RENDER = [
  "savedAnswer",
  "savedDisk",
  "reading",
  "scanAnswer",
  "keptHow",
  "liveKept",
  "keptActs",
  "source",
  "showOlder",
  "older",
  "hourKept",
  "disk",
  "diskOnly",
  "copiesKept",
  "copiesAnswer",
  "partition",
  "buckets",
  "looking",
  "diskSession",
  "keepOnItsWay",
  "groups",
  "sections",
];

// The walk's Mac, in small (VM walk 3, 12-03): a Raycast Scan of Safe to clean 18.5 GB, Yours 11.8 GB, Keep 2.4 GB.
export const GB = 1_000_000_000;
export const TICKETS = "/Users/y/Downloads/Concert tickets.pdf";
type Item = DiskScan["sections"][number]["items"][number];
export const item = (id: string, label: string, path: string, sizeBytes: number, group: string): Item => ({
  id,
  label,
  path,
  sizeBytes,
  defaultSelected: group === "rebuildable",
  tier: group === "rebuildable" ? "recommended" : "needs-review",
  group,
});
export const raycastScan: DiskScan = {
  sessionID: "SCAN",
  sections: [
    {
      id: "caches",
      title: "Caches",
      items: [
        item("C1", "Xcode DerivedData", "/Users/y/Library/Developer/Xcode/DerivedData", 12 * GB, "rebuildable"),
        item("C2", "npm cache", "/Users/y/.npm/_cacache", 6.5 * GB, "rebuildable"),
      ],
    },
    {
      id: "downloads",
      title: "Downloads",
      items: [
        item("Y1", "Windows11_InsiderPreview_ARM64.iso", "/Users/y/Downloads/Windows11.iso", 6 * GB, "clutter"),
        item("Y2", "Ubuntu 24.04 desktop arm64.iso", "/Users/y/Downloads/Ubuntu.iso", 5.8 * GB, "clutter"),
        item("Y3", "Concert tickets.pdf", TICKETS, 1_800_000, "clutter"),
      ],
    },
    {
      id: "keep",
      title: "Photos",
      items: [item("K1", "Photos Library", "/Users/y/Pictures/Photos Library.photoslibrary", 2.4 * GB, "personal")],
    },
  ],
};
/** Mint's own last Scan from earlier in the day, with its own ids and session: Safe to clean 5 GB. */
export const mintOlderScan: DiskScan = {
  sessionID: "SAVED",
  sections: [
    {
      id: "caches",
      title: "Caches",
      items: [item("M1", "Xcode DerivedData", "/Users/y/Library/Developer/Xcode/DerivedData", 5 * GB, "rebuildable")],
    },
    {
      id: "downloads",
      title: "Downloads",
      items: [item("M2", "Concert tickets.pdf", TICKETS, 1_800_000, "clutter")],
    },
  ],
};
export const copies: OptimizeScan = {
  sessionID: "COPIES",
  includesCompressions: true,
  items: [
    {
      id: "P1",
      path: "/Users/y/Movies/clip.mov",
      estimatedSavingBytes: 4.5 * GB,
      kind: "compression",
      reason: "Not opened in 90 days",
    },
  ],
};
export const present: OptimizePresent = { offeredItemIDs: ["P1"], supersededDiskItemIDs: [] };

/** The move of the walk: "Concert tickets.pdf" from Yours to the Trash, sent with the Raycast Scan's session. */
export const moveRun = (startedAt: number, answerFile: string): DiskRun => ({
  token: "MOVE",
  key: "yours",
  verb: "Moving to the Trash",
  rows: [{ id: "Y3", path: TICKETS, bytes: 1_800_000 }],
  permanent: false,
  startedAt,
  answerFile,
  sessionID: "SCAN",
});
export const moved: DiskClean = {
  cleanedCount: 1,
  failedCount: 0,
  movedToTrashBytes: 1_800_000,
  permanentlyDeletedBytes: 0,
  blockedCount: 0,
  nextSessionID: "NEXT",
};

/** A section's titles, by key, from what the view lists. */
export function titlesOf(sections: unknown, key: string): string[] {
  const section = (sections as Array<{ key: string; rows: Array<{ entry: { title: string } }> }>).find(
    (one) => one.key === key,
  );
  return section?.rows.map((row) => row.entry.title) ?? [];
}

/** A section's listed bytes, by key. */
export function bytesOf(sections: unknown, key: string): number | undefined {
  return (sections as Array<{ key: string; bytes: number }>).find((one) => one.key === key)?.bytes;
}
