import { destinationsSpec, type FavoriteFolder } from "../destinations";
import { FileKitError } from "../errors";
import { validateScaffold } from "../scaffold/engine";
import type { Scaffold } from "../scaffold/types";
import { hasDangerousKey, isRecord } from "../storage/versioned";
import { validateTemplate } from "../templates/custom";
import type { FileTemplate } from "../templates/types";
import { type TypeUsage, typeUsageSpec } from "../templates/usage";
import { validateWorkflow } from "../workflows/engine";
import type { Workflow } from "../workflows/types";
import { validateRule } from "../organize/rules";
import type { OrganizeRule } from "../organize/types";
import { homeSpec, type HomeState } from "../home/state";
import { recentTagsSpec } from "../macos/tags";
import { journalSpec } from "../operations/journal";
import type { FileOperation } from "../operations/types";
import { runsSpec, type WorkflowRun } from "../workflows/history";
import { type MediaPreset, validatePresets } from "../media/presets";
import { type SavedSearch, validateSavedSearches } from "../search/saved";
import { type SyncProfile, validateProfiles } from "../sync/profiles";

/** Everything beyond settings: recent places and tags, Home pins, and (optionally) history. */
export interface BundleExtras {
  recentDestinations?: string[];
  recentTags?: string[];
  home?: HomeState;
  journal?: FileOperation[];
  runs?: WorkflowRun[];
}

export type Collection = "workflows" | "templates";

export const BUNDLE_LIMIT_BYTES = 10 * 1024 * 1024;

export interface SettingsBundle {
  app: "filekit";
  format: 1;
  exportedAt: string;
  templates: FileTemplate[];
  scaffolds: Scaffold[];
  workflows: Workflow[];
  favoriteFolders: FavoriteFolder[];
  typeUsage: TypeUsage;
  organizeRules: OrganizeRule[];
  /** Since v2.2; older files don't have it. */
  mediaPresets?: MediaPreset[];
  /** Since v2.3. */
  savedSearches?: SavedSearch[];
  /** Since v2.5. */
  syncProfiles?: SyncProfile[];
  extras?: BundleExtras;
  /** Set for shareable subsets; these always merge into what you have. */
  collection?: Collection;
}

export type BundleParts = Omit<SettingsBundle, "app" | "format" | "exportedAt" | "collection">;

/** Only the parts a collection shares. */
export function collectionParts(parts: BundleParts, collection: Collection): BundleParts {
  return {
    templates: collection === "templates" ? parts.templates : [],
    scaffolds: collection === "templates" ? parts.scaffolds : [],
    workflows: collection === "workflows" ? parts.workflows : [],
    favoriteFolders: [],
    typeUsage: { favorites: [], recents: [] },
    organizeRules: collection === "workflows" ? parts.organizeRules : [],
    mediaPresets: collection === "workflows" ? parts.mediaPresets : [],
    savedSearches: collection === "workflows" ? parts.savedSearches : [],
    syncProfiles: [],
  };
}

export function serializeBundle(parts: BundleParts, now: Date = new Date(), collection?: Collection): string {
  const bundle: SettingsBundle = {
    app: "filekit",
    format: 1,
    exportedAt: now.toISOString(),
    ...parts,
    ...(collection ? { collection } : {}),
  };
  return `${JSON.stringify(bundle, null, 2)}\n`;
}

export interface ParsedBundle {
  parts: BundleParts;
  collection?: Collection;
  /** Entries that were dropped because they were invalid. */
  dropped: number;
}

function keep<T>(values: unknown, validate: (v: unknown) => T | undefined): { items: T[]; dropped: number } {
  if (!Array.isArray(values)) return { items: [], dropped: 0 };
  const items = values.map(validate).filter((v): v is T => v !== undefined);
  return { items, dropped: values.length - items.length };
}

/** Parses an exported file. Every entry is validated the same way stored data is; bad entries are dropped. */
export function parseBundle(text: string): ParsedBundle {
  if (Buffer.byteLength(text) > BUNDLE_LIMIT_BYTES) {
    throw new FileKitError("too-large", "The settings file is larger than 10 MB");
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new FileKitError("not-supported", "This isn't a FileKit settings file", "It isn't valid JSON.");
  }
  if (!isRecord(raw) || (raw.app !== "filekit" && raw.app !== "file-kit") || raw.format !== 1) {
    throw new FileKitError("not-supported", "This isn't a FileKit settings file");
  }
  if (hasDangerousKey(raw)) {
    throw new FileKitError("not-supported", "The settings file contains unsafe keys");
  }
  const templates = keep(raw.templates, validateTemplate);
  const scaffolds = keep(raw.scaffolds, validateScaffold);
  const workflows = keep(raw.workflows, validateWorkflow);
  const rules = keep(raw.organizeRules, validateRule);
  const favorites = destinationsSpec.validate({ favorites: raw.favoriteFolders, recents: [] })?.favorites ?? [];
  const usage = typeUsageSpec.validate(raw.typeUsage) ?? typeUsageSpec.fallback();
  const favoritesDropped = Array.isArray(raw.favoriteFolders) ? raw.favoriteFolders.length - favorites.length : 0;
  return {
    parts: {
      templates: templates.items,
      scaffolds: scaffolds.items,
      workflows: workflows.items,
      favoriteFolders: favorites,
      typeUsage: usage,
      organizeRules: rules.items,
      ...(Array.isArray(raw.mediaPresets) ? { mediaPresets: validatePresets(raw.mediaPresets) } : {}),
      ...(Array.isArray(raw.savedSearches) ? { savedSearches: validateSavedSearches(raw.savedSearches) } : {}),
      ...(Array.isArray(raw.syncProfiles) ? { syncProfiles: validateProfiles(raw.syncProfiles) } : {}),
      ...(isRecord(raw.extras) ? { extras: parseExtras(raw.extras) } : {}),
    },
    ...(raw.collection === "workflows" || raw.collection === "templates" ? { collection: raw.collection } : {}),
    dropped: templates.dropped + scaffolds.dropped + workflows.dropped + favoritesDropped + rules.dropped,
  };
}

function parseExtras(e: Record<string, unknown>): BundleExtras {
  const out: BundleExtras = {};
  const recents = destinationsSpec.validate({ favorites: [], recents: e.recentDestinations })?.recents;
  if (recents?.length) out.recentDestinations = recents;
  const tags = recentTagsSpec.validate(e.recentTags);
  if (tags?.length) out.recentTags = tags;
  if (e.home !== undefined) out.home = homeSpec.validate(e.home);
  if (e.journal !== undefined) out.journal = journalSpec.validate(e.journal);
  if (e.runs !== undefined) out.runs = runsSpec.validate(e.runs);
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as BundleExtras;
}

function mergeExtras(a: BundleExtras = {}, b: BundleExtras = {}): BundleExtras {
  const byId = <T extends { id: string }>(x: T[] = [], y: T[] = []) => [
    ...new Map([...x, ...y].map((i) => [i.id, i])).values(),
  ];
  return {
    recentDestinations: [...new Set([...(a.recentDestinations ?? []), ...(b.recentDestinations ?? [])])].slice(0, 10),
    recentTags: [...new Set([...(a.recentTags ?? []), ...(b.recentTags ?? [])])].slice(0, 30),
    home: {
      pinned: [...new Set([...(a.home?.pinned ?? []), ...(b.home?.pinned ?? [])])],
      recent: a.home?.recent ?? b.home?.recent ?? [],
      onboarded: Boolean(a.home?.onboarded || b.home?.onboarded),
    },
    journal: byId(a.journal, b.journal)
      .sort((x, y) => y.timestamp - x.timestamp)
      .slice(0, 1000),
    runs: byId(a.runs, b.runs)
      .sort((x, y) => y.startedAt - x.startedAt)
      .slice(0, 50),
  };
}

export type ImportMode = "merge" | "replace";

function mergeById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const byId = new Map(current.map((x) => [x.id, x]));
  for (const item of incoming) byId.set(item.id, item);
  return [...byId.values()];
}

/** Merge keeps what you have and adds or updates incoming entries by id; replace swaps everything. */
export function combine(current: BundleParts, incoming: BundleParts, mode: ImportMode): BundleParts {
  if (mode === "replace") return incoming;
  const favorites = new Map(current.favoriteFolders.map((f) => [f.path, f]));
  for (const f of incoming.favoriteFolders) favorites.set(f.path, f);
  return {
    templates: mergeById(current.templates, incoming.templates),
    scaffolds: mergeById(current.scaffolds, incoming.scaffolds),
    workflows: mergeById(current.workflows, incoming.workflows),
    organizeRules: mergeById(current.organizeRules, incoming.organizeRules),
    mediaPresets: mergeById(current.mediaPresets ?? [], incoming.mediaPresets ?? []),
    savedSearches: mergeById(current.savedSearches ?? [], incoming.savedSearches ?? []),
    syncProfiles: mergeById(current.syncProfiles ?? [], incoming.syncProfiles ?? []),
    ...(current.extras || incoming.extras ? { extras: mergeExtras(current.extras, incoming.extras) } : {}),
    favoriteFolders: [...favorites.values()],
    typeUsage: {
      favorites: [...new Set([...current.typeUsage.favorites, ...incoming.typeUsage.favorites])],
      recents: current.typeUsage.recents,
      ...((current.typeUsage.defaultType ?? incoming.typeUsage.defaultType)
        ? { defaultType: current.typeUsage.defaultType ?? incoming.typeUsage.defaultType }
        : {}),
    },
  };
}

export function bundleSummary(parts: BundleParts): string {
  const n = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  return [
    n(parts.templates.length, "file template"),
    n(parts.scaffolds.length, "project template"),
    n(parts.workflows.length, "workflow"),
    n(parts.organizeRules.length, "organize rule"),
    n(parts.favoriteFolders.length, "favorite folder"),
  ].join(", ");
}
