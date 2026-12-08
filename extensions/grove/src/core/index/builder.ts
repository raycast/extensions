import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { GroveConfig } from "../config";
import { GitClassifier } from "../git/classifier";
import { GitLocation } from "../git/location";
import { listWorktrees } from "../git/worktrees";
import { isSameOrUnder, pathKey } from "../paths";
import { CatalogScanner, FoundItem, ScanOptions } from "../scanner";
import { VsRecentItem } from "../vs/recent";
import { FreshnessReport } from "./freshness";
import { IndexedItem, IndexSnapshot, isEmptySnapshot, lastFullScan, writeTime } from "./snapshot";

export interface BuildOptions {
  /** Visual Studio's recent solutions; leave out to not include them. */
  vsRecent?: () => VsRecentItem[];
  scan?: ScanOptions;
}

/** Builds index snapshots: a full scan, or an update of the worktrees that changed. */
export class IndexBuilder {
  readonly fingerprint: string;

  constructor(
    private readonly config: GroveConfig,
    private readonly options: BuildOptions = {},
  ) {
    this.fingerprint = computeFingerprint(config, options.vsRecent !== undefined);
  }

  async buildFull(): Promise<IndexSnapshot> {
    const classifier = new GitClassifier();
    const scanner = new CatalogScanner(classifier, this.config.skipFolderNames, this.options.scan);
    const scan = await scanner.scan(this.config.catalog);

    const items = new Map<string, IndexedItem>();
    for (const found of scan.items) {
      items.set(pathKey(found.path), fromFound(found));
    }
    const rootEntries = new Map<string, { root: string; entryIndex: number }>();
    for (const root of scan.roots) {
      rootEntries.set(pathKey(root.path), { root: root.path, entryIndex: root.entryIndex });
    }
    this.addVsRecent(items, rootEntries, classifier);
    return this.assemble(items, rootEntries, classifier, Date.now());
  }

  /** Applies a freshness report. Falls back to a full scan when the catalog or config changed. */
  async update(current: IndexSnapshot, changes: FreshnessReport): Promise<IndexSnapshot> {
    if (changes.needsFullRebuild || isEmptySnapshot(current) || current.configFingerprint !== this.fingerprint) {
      return this.buildFull();
    }

    const classifier = new GitClassifier();
    const scanner = new CatalogScanner(classifier, this.config.skipFolderNames, this.options.scan);
    const items = new Map(current.items.map((i) => [pathKey(i.path), i] as const));
    const rootEntries = new Map(
      current.worktrees.map((w) => [pathKey(w.root), { root: w.root, entryIndex: w.entryIndex }] as const),
    );

    for (const root of changes.removed) {
      removeUnder(items, root);
      for (const [key, value] of rootEntries) {
        if (isSameOrUnder(value.root, root)) {
          rootEntries.delete(key);
        }
      }
    }

    const rescans = new Map<string, { root: string; entryIndex: number }>();
    for (const added of changes.added) {
      rescans.set(pathKey(added.root), added);
    }
    for (const root of changes.contentChanged) {
      const known = rootEntries.get(pathKey(root));
      if (known && !rescans.has(pathKey(root))) {
        rescans.set(pathKey(root), known);
      }
    }

    for (const { root, entryIndex } of rescans.values()) {
      // Worktrees known only through Visual Studio's recent list have no entry to scan with.
      if (entryIndex < 0 || entryIndex >= this.config.catalog.length) {
        continue;
      }
      removeUnder(items, root);
      const scan = await scanner.scanWorktree(root, this.config.catalog[entryIndex], entryIndex);
      for (const found of scan.items) {
        items.set(pathKey(found.path), fromFound(found));
      }
      for (const scanned of scan.roots) {
        rootEntries.set(pathKey(scanned.path), { root: scanned.path, entryIndex: scanned.entryIndex });
      }
    }

    // Drop recent-list items whose file is gone, without rescanning.
    for (const [key, item] of items) {
      if (item.source === "vsRecent" && !fs.existsSync(item.path)) {
        items.delete(key);
      }
    }

    // Classifying every root afresh re-reads HEAD, which covers branch switches.
    return this.assemble(items, rootEntries, classifier, lastFullScan(current));
  }

  private addVsRecent(
    items: Map<string, IndexedItem>,
    rootEntries: Map<string, { root: string; entryIndex: number }>,
    classifier: GitClassifier,
  ): void {
    if (!this.options.vsRecent) {
      return;
    }
    const add = (file: string, root: string | undefined) => {
      items.set(pathKey(file), {
        path: file,
        kind: "file",
        mtimeMs: writeTime(file),
        ...(root !== undefined ? { worktreeRoot: root } : {}),
        entryIndex: -1,
        source: "vsRecent",
      });
      if (root !== undefined && !rootEntries.has(pathKey(root))) {
        rootEntries.set(pathKey(root), { root, entryIndex: -1 });
      }
    };

    for (const recent of this.options.vsRecent()) {
      if (items.has(pathKey(recent.path)) || !fs.existsSync(recent.path)) {
        continue;
      }
      const location = classifier.classify(path.dirname(recent.path));
      add(recent.path, location?.worktreeRoot);
      if (!location) {
        continue;
      }
      // The same solution in the repo's other worktrees.
      const relative = path.relative(location.worktreeRoot, recent.path);
      for (const worktree of listWorktrees(location.commonDir)) {
        const sibling = path.join(worktree.root, relative);
        if (!items.has(pathKey(sibling)) && fs.existsSync(sibling)) {
          add(sibling, worktree.root);
        }
      }
    }
  }

  private assemble(
    items: Map<string, IndexedItem>,
    rootEntries: Map<string, { root: string; entryIndex: number }>,
    classifier: GitClassifier,
    fullScanMs: number,
  ): IndexSnapshot {
    const locations: Record<string, GitLocation> = {};
    for (const [key, { root }] of rootEntries) {
      const location = classifier.classifyRoot(root);
      if (location) {
        locations[key] = location;
      }
    }

    const finalItems: IndexedItem[] = [];
    for (const item of items.values()) {
      if (item.worktreeRoot !== undefined && !locations[pathKey(item.worktreeRoot)]) {
        const location = classifier.classifyRoot(item.worktreeRoot);
        if (location) {
          locations[pathKey(item.worktreeRoot)] = location;
        } else {
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          const { worktreeRoot, ...rest } = item;
          finalItems.push(rest);
          continue;
        }
      }
      finalItems.push(item);
    }

    const worktrees = Object.entries(locations).map(([key, l]) => ({
      root: l.worktreeRoot,
      entryIndex: rootEntries.get(key)?.entryIndex ?? -1,
      headMs: writeTime(path.join(l.gitDir, "HEAD")),
      indexMs: writeTime(path.join(l.gitDir, "index")),
    }));

    const folders: IndexSnapshot["folders"] = [];
    const seen = new Set<string>();
    for (const entry of this.config.catalog) {
      if (!seen.has(pathKey(entry.path))) {
        seen.add(pathKey(entry.path));
        folders.push({ path: entry.path, mtimeMs: writeTime(entry.path) });
      }
    }
    for (const l of Object.values(locations)) {
      const worktreesFolder = path.join(l.commonDir, "worktrees");
      if (!seen.has(pathKey(worktreesFolder))) {
        seen.add(pathKey(worktreesFolder));
        folders.push({ path: worktreesFolder, mtimeMs: writeTime(worktreesFolder), commonDir: l.commonDir });
      }
    }

    return {
      items: finalItems,
      locations,
      worktrees,
      folders,
      builtMs: Date.now(),
      fullScanMs,
      configFingerprint: this.fingerprint,
    };
  }
}

/**
 * Identifies the parts of the config that decide what a scan finds, so a snapshot built with
 * another config is rescanned. Case and the order of skipped names don't matter.
 */
export function computeFingerprint(config: GroveConfig, includeVsRecent: boolean): string {
  let text = "";
  for (const e of config.catalog) {
    text += `${e.path}|${e.patterns}|${e.depth}|${e.folders}|${e.exclude.join(";")}\n`;
  }
  const skip = [...config.skipFolderNames].map((n) => n.toUpperCase()).sort();
  text += `${skip.join(";")}\n${includeVsRecent}`;
  return createHash("sha256").update(text.toUpperCase(), "utf8").digest("hex").toUpperCase().slice(0, 16);
}

function fromFound(found: FoundItem): IndexedItem {
  return { ...found, source: "catalog" };
}

function removeUnder(items: Map<string, IndexedItem>, root: string): void {
  for (const [key, item] of items) {
    if (isSameOrUnder(item.path, root)) {
      items.delete(key);
    }
  }
}
