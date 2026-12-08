import { environment, getPreferenceValues, LocalStorage } from "@raycast/api";
import { executeSQL } from "@raycast/utils";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { WriteOptions } from "./config-file";
import { recentProjects, RecentProject } from "./opencode-history";
import { globalConfigDir } from "./paths";
import {
  combineProjects,
  EMPTY_PROJECT_LIST,
  parseRoots,
  ProjectEntry,
  ProjectList,
  scanForProjects,
} from "./projects";
import { ActiveRecord, BUILT_IN_PRESETS, freePresetId, Preset, readPresetDir, serializePreset } from "./presets";
import { LoadedSchema, loadSchema, SchemaKind } from "./schema-store";

/** Raycast-specific glue. Kept apart so the rest of `lib/` stays testable outside Raycast. */

export const backupDir = path.join(environment.supportPath, "backups");

export function writeOptions(): WriteOptions {
  return { backupDir };
}

const schemaCache = new Map<SchemaKind, Promise<LoadedSchema>>();

/**
 * The schema for this command run. Shared by every screen, so the validator compiled for it
 * (cached per schema object) is built once instead of on every load.
 */
export function loadExtensionSchema(kind: SchemaKind): Promise<LoadedSchema> {
  let pending = schemaCache.get(kind);
  if (!pending) {
    pending = loadSchema(kind, {
      assetsPath: environment.assetsPath,
      cacheDir: path.join(environment.supportPath, "schema"),
    });
    pending.catch(() => schemaCache.delete(kind));
    schemaCache.set(kind, pending);
  }
  return pending;
}

export function preferences() {
  return getPreferenceValues<ExtensionPreferences>();
}

const PROJECTS_KEY = "projects";

export async function loadProjectList(): Promise<ProjectList> {
  const raw = await LocalStorage.getItem<string>(PROJECTS_KEY);
  if (!raw) return EMPTY_PROJECT_LIST;
  try {
    const parsed = JSON.parse(raw) as Partial<ProjectList>;
    return { pinned: parsed.pinned ?? [], hidden: parsed.hidden ?? [] };
  } catch {
    return EMPTY_PROJECT_LIST;
  }
}

export async function saveProjectList(list: ProjectList): Promise<void> {
  await LocalStorage.setItem(PROJECTS_KEY, JSON.stringify(list));
}

export async function updateProjectList(update: (list: ProjectList) => ProjectList): Promise<ProjectList> {
  const next = update(await loadProjectList());
  await saveProjectList(next);
  return next;
}

export async function discoverProjects(): Promise<string[]> {
  const prefs = preferences();
  const roots = parseRoots(prefs.projectRoots, os.homedir());
  if (roots.length === 0) return [];
  return scanForProjects(roots, Number(prefs.scanDepth ?? 3));
}

/** Folders the user has run OpenCode in, unless turned off in the preferences. */
export async function recentOpenCodeProjects(): Promise<RecentProject[]> {
  if (preferences().includeRecentProjects === false) return [];
  return recentProjects({ exclude: [globalConfigDir()], query: executeSQL });
}

/** Pinned, discovered and recently used projects, as shown in the extension. */
export async function listProjectEntries(): Promise<ProjectEntry[]> {
  const [list, discovered, recent] = await Promise.all([
    loadProjectList(),
    discoverProjects(),
    recentOpenCodeProjects(),
  ]);
  return combineProjects(list, discovered, recent);
}

/** Where secrets moved out of config files are stored (outside any project). */
export function secretsDir(): string {
  return path.join(globalConfigDir(), "secrets");
}

// ---------------------------------------------------------------------------------------------
// Presets
// ---------------------------------------------------------------------------------------------

export const presetsDir = path.join(environment.supportPath, "presets");

export async function loadAllPresets(): Promise<{ presets: Preset[]; errors: { file: string; message: string }[] }> {
  const { presets, errors } = await readPresetDir(presetsDir);
  return { presets: [...presets, ...BUILT_IN_PRESETS], errors };
}

export async function savePreset(preset: Preset): Promise<Preset> {
  await fs.mkdir(presetsDir, { recursive: true });
  const id =
    preset.builtIn || !preset.id || preset.id.startsWith("builtin:")
      ? await freePresetId(presetsDir, preset.name)
      : preset.id;
  const saved = { ...preset, id, builtIn: undefined };
  const file = path.join(presetsDir, `${id}.json`);
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, serializePreset(saved), "utf8");
  await fs.rename(temp, file);
  return saved;
}

export function presetFile(preset: Preset): string | undefined {
  return preset.builtIn ? undefined : path.join(presetsDir, `${preset.id}.json`);
}

const ACTIVE_KEY = "presets.active";

export async function loadActivePresets(): Promise<Record<string, ActiveRecord>> {
  const raw = await LocalStorage.getItem<string>(ACTIVE_KEY);
  try {
    return raw ? (JSON.parse(raw) as Record<string, ActiveRecord>) : {};
  } catch {
    return {};
  }
}

export async function recordActivePreset(scopeId: string, record: ActiveRecord | undefined): Promise<void> {
  const all = await loadActivePresets();
  if (record) all[scopeId] = record;
  else delete all[scopeId];
  await LocalStorage.setItem(ACTIVE_KEY, JSON.stringify(all));
}
