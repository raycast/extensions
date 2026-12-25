import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { BUILTIN_CATEGORIES, defaultCatalog, SEED_PRESETS } from "./defaults.ts";
import { matchWebAppsToSites, scanInstalledApps, type InstalledApp } from "./installed-apps.ts";
import { ensurePrivateDir, readFileNoFollow, supportPaths, writeAtomicJson } from "./ipc.ts";
import type { Catalog, Category, Config, Hook, Preset } from "./types.ts";
import {
  findMissingCategoryIds,
  validateCatalog,
  validateCategory,
  validateHook,
  validatePreset,
  ValidationError,
} from "./validate.ts";

const LOCK_RETRY_MS = 25;
const LOCK_TIMEOUT_MS = 3_000;

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ESRCH") return false;
    // EPERM means process exists under another permission context
    return true;
  }
}

function tryRecoverAbandonedLock(lockDir: string): boolean {
  const ownerFile = path.join(lockDir, "owner.json");
  try {
    const raw = readFileNoFollow(ownerFile);
    if (raw !== null) {
      const parsed = JSON.parse(raw) as { pid?: unknown };
      if (typeof parsed.pid === "number" && !isProcessAlive(parsed.pid)) {
        fs.rmSync(lockDir, { recursive: true, force: true });
        return true;
      }
      return false;
    }
    // Without an owner PID there is no evidence of process death.
    return false;
  } catch {
    return false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function acquireDirectoryLock(lockDir: string, timeoutMs = LOCK_TIMEOUT_MS): Promise<() => void> {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    try {
      fs.mkdirSync(lockDir, { mode: 0o700 });
      const ownerPath = path.join(lockDir, "owner.json");
      writeAtomicJson(ownerPath, { pid: process.pid, at: Date.now() });
      return () => {
        try {
          fs.rmSync(lockDir, { recursive: true, force: true });
        } catch {
          // ignore cleanup failure
        }
      };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "EEXIST") {
        throw err;
      }
      if (tryRecoverAbandonedLock(lockDir)) {
        continue;
      }
      if (Date.now() >= deadline) {
        throw new Error("Timed out waiting for " + path.basename(lockDir));
      }
      await sleep(LOCK_RETRY_MS);
    }
  }
}

function readCatalogRaw(catalogPath: string): Catalog | null {
  const raw = readFileNoFollow(catalogPath);
  if (raw === null) return null;
  const parsed: unknown = JSON.parse(raw);
  return validateCatalog(parsed);
}

export const CATALOG_SEED_VERSION = 2;

/** Previous (seed v1) built-in preset category lists, used to detect untouched presets. */
const LEGACY_PRESET_CATEGORY_IDS: Record<string, string[]> = {
  "morning-journal-20m": [],
  "deep-work-150m": ["social", "messaging", "email"],
};

function seedVersionPath(catalogPath: string): string {
  return path.join(path.dirname(catalogPath), "catalog-seed.json");
}

function readSeedVersion(catalogPath: string): number {
  try {
    const raw = readFileNoFollow(seedVersionPath(catalogPath));
    if (raw === null) return 1;
    const parsed = JSON.parse(raw) as { seedVersion?: unknown };
    return typeof parsed.seedVersion === "number" ? parsed.seedVersion : 1;
  } catch {
    return 1;
  }
}

function sameSet(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

/**
 * Upgrade untouched built-in categories and presets to the current seed.
 * Built-in categories are read-only, so they always take the latest defaults.
 * Built-in presets are upgraded only if they still match the previous seed; user edits and
 * custom categories/presets are preserved.
 */
export function migrateCatalogSeed(catalog: Catalog): Catalog {
  const categories = catalog.categories.map((cat) => {
    const def = BUILTIN_CATEGORIES.find((d) => d.id === cat.id);
    if (!cat.builtin || !def) return cat;
    return { ...cat, name: def.name, apps: [...def.apps], sites: [...def.sites] };
  });
  for (const def of BUILTIN_CATEGORIES) {
    if (!categories.some((c) => c.id === def.id)) {
      categories.push({ ...def, apps: [...def.apps], sites: [...def.sites] });
    }
  }

  const presets = catalog.presets.map((preset) => {
    const def = SEED_PRESETS.find((d) => d.id === preset.id);
    const legacy = LEGACY_PRESET_CATEGORY_IDS[preset.id];
    if (!def || !legacy) return preset;
    const untouched =
      preset.config.apps.length === 0 && preset.config.sites.length === 0 && sameSet(preset.config.categoryIds, legacy);
    if (!untouched) return preset;
    return { ...preset, config: { ...preset.config, categoryIds: [...def.config.categoryIds] } };
  });

  return { ...catalog, categories, presets };
}

/**
 * Resolve categories against apps installed on this Mac:
 * built-in category apps are limited to installed ones (no clutter of uninstalled bundle IDs),
 * and installed web apps whose start URL matches a category website (e.g. Helium's X.app) are added.
 */
export function resolveCategoriesForInstalledApps(catalog: Catalog, installed: InstalledApp[]): Catalog {
  if (installed.length === 0) return catalog;
  const installedIds = new Set(installed.map((a) => a.bundleId));
  return {
    ...catalog,
    categories: catalog.categories.map((cat) => {
      const base = cat.builtin ? cat.apps.filter((id) => installedIds.has(id)) : [...cat.apps];
      const webApps = matchWebAppsToSites(cat.sites, installed);
      return { ...cat, apps: [...new Set([...base, ...webApps])] };
    }),
  };
}

function resolveInstalled(catalog: Catalog): Catalog {
  return resolveCategoriesForInstalledApps(catalog, scanInstalledApps());
}

/** Migrate an existing v1-seeded catalog once, under the catalog lock, then resolve installed apps. */
async function upgradeAndResolve(paths: { catalog: string; catalogLock: string }, existing: Catalog): Promise<Catalog> {
  if (readSeedVersion(paths.catalog) >= CATALOG_SEED_VERSION) {
    return resolveInstalled(existing);
  }
  const release = await acquireDirectoryLock(paths.catalogLock);
  let catalog = existing;
  try {
    const current = readCatalogRaw(paths.catalog) ?? existing;
    catalog = current;
    if (readSeedVersion(paths.catalog) < CATALOG_SEED_VERSION) {
      catalog = { ...migrateCatalogSeed(current), rev: current.rev + 1 };
      writeAtomicJson(paths.catalog, catalog);
      writeAtomicJson(seedVersionPath(paths.catalog), { seedVersion: CATALOG_SEED_VERSION });
    }
  } finally {
    release();
  }
  return resolveInstalled(catalog);
}

export async function loadCatalog(supportPath: string): Promise<Catalog> {
  const paths = supportPaths(supportPath);
  ensurePrivateDir(paths.root);

  const existing = readCatalogRaw(paths.catalog);
  if (existing !== null) {
    return upgradeAndResolve(paths, existing);
  }

  // Seed once under exclusive lock
  const release = await acquireDirectoryLock(paths.catalogLock);
  try {
    const doubleChecked = readCatalogRaw(paths.catalog);
    if (doubleChecked !== null) {
      return resolveInstalled(doubleChecked);
    }
    const seeded = defaultCatalog();
    writeAtomicJson(paths.catalog, seeded);
    writeAtomicJson(seedVersionPath(paths.catalog), { seedVersion: CATALOG_SEED_VERSION });
    return resolveInstalled(seeded);
  } finally {
    release();
  }
}

export async function mutateCatalog<T>(
  supportPath: string,
  mutator: (current: Catalog) => { catalog: Catalog; result: T },
  expectedRev?: number,
): Promise<{ catalog: Catalog; result: T }> {
  const paths = supportPaths(supportPath);
  ensurePrivateDir(paths.root);

  const release = await acquireDirectoryLock(paths.catalogLock);
  try {
    let current = readCatalogRaw(paths.catalog);
    if (current === null) {
      current = defaultCatalog();
      writeAtomicJson(seedVersionPath(paths.catalog), { seedVersion: CATALOG_SEED_VERSION });
    } else if (readSeedVersion(paths.catalog) < CATALOG_SEED_VERSION) {
      // Apply the seed upgrade before mutating so a stale write cannot undo it.
      current = { ...migrateCatalogSeed(current), rev: current.rev + 1 };
      writeAtomicJson(paths.catalog, current);
      writeAtomicJson(seedVersionPath(paths.catalog), { seedVersion: CATALOG_SEED_VERSION });
    }
    if (expectedRev !== undefined && current.rev !== expectedRev) {
      throw new ValidationError("Catalog was modified by another action; please retry.");
    }

    const { catalog: draft, result } = mutator(current);
    const next: Catalog = validateCatalog({
      ...draft,
      v: 1,
      rev: current.rev + 1,
    });

    writeAtomicJson(paths.catalog, next);
    return { catalog: next, result };
  } finally {
    release();
  }
}

function assertUniqueName(
  items: Array<{ id: string; name: string }>,
  name: string,
  excludeId: string | null,
  label: string,
): void {
  const key = name.trim().toLowerCase();
  if (!key) throw new ValidationError(`${label} name is required`);
  const clash = items.find((item) => item.id !== excludeId && item.name.trim().toLowerCase() === key);
  if (clash) {
    throw new ValidationError(`A ${label.toLowerCase()} named "${clash.name}" already exists`);
  }
}

export async function saveCategory(
  supportPath: string,
  input: Omit<Category, "id" | "builtin"> & { id?: string },
  expectedRev?: number,
): Promise<{ catalog: Catalog; category: Category }> {
  const { catalog, result } = await mutateCatalog(
    supportPath,
    (current) => {
      const existing = input.id ? current.categories.find((c) => c.id === input.id) : undefined;
      if (existing?.builtin) {
        throw new ValidationError("Built-in categories are read-only. Duplicate it to customize.");
      }

      const id = existing ? existing.id : randomUUID();
      const validated = validateCategory({
        id,
        name: input.name,
        builtin: false,
        apps: input.apps,
        sites: input.sites,
      });

      assertUniqueName(current.categories, validated.name, existing ? existing.id : null, "Category");

      const categories = existing
        ? current.categories.map((c) => (c.id === existing.id ? validated : c))
        : [...current.categories, validated];

      return { catalog: { ...current, categories }, result: validated };
    },
    expectedRev,
  );
  return { catalog, category: result };
}

export async function duplicateCategory(
  supportPath: string,
  sourceCategoryId: string,
): Promise<{ catalog: Catalog; category: Category }> {
  const { catalog, result } = await mutateCatalog(supportPath, (current) => {
    const source = current.categories.find((c) => c.id === sourceCategoryId);
    if (!source) {
      throw new ValidationError("Category not found");
    }

    const existingNames = new Set(current.categories.map((c) => c.name.trim().toLowerCase()));
    let candidateName = `${source.name} Copy`;
    let suffix = 2;
    while (existingNames.has(candidateName.toLowerCase())) {
      candidateName = `${source.name} Copy ${suffix}`;
      suffix += 1;
    }

    const copy = validateCategory({
      id: randomUUID(),
      name: candidateName,
      builtin: false,
      apps: [...source.apps],
      sites: [...source.sites],
    });

    return {
      catalog: { ...current, categories: [...current.categories, copy] },
      result: copy,
    };
  });
  return { catalog, category: result };
}

export function findPresetsUsingCategory(catalog: Catalog, categoryId: string): Preset[] {
  return catalog.presets.filter((p) => p.config.categoryIds.includes(categoryId));
}

export async function deleteCategory(
  supportPath: string,
  categoryId: string,
  expectedRev?: number,
): Promise<{ catalog: Catalog; affectedPresets: string[] }> {
  const { catalog, result } = await mutateCatalog(
    supportPath,
    (current) => {
      const target = current.categories.find((c) => c.id === categoryId);
      if (!target) {
        throw new ValidationError("Category not found");
      }
      if (target.builtin) {
        throw new ValidationError("Built-in categories cannot be deleted");
      }

      const affectedPresets: string[] = [];
      const presets = current.presets.map((preset) => {
        if (!preset.config.categoryIds.includes(categoryId)) return preset;
        affectedPresets.push(preset.name);
        return {
          ...preset,
          config: {
            ...preset.config,
            categoryIds: preset.config.categoryIds.filter((id) => id !== categoryId),
          },
        };
      });

      const categories = current.categories.filter((c) => c.id !== categoryId);
      return {
        catalog: { ...current, categories, presets },
        result: affectedPresets,
      };
    },
    expectedRev,
  );
  return { catalog, affectedPresets: result };
}

export async function savePreset(
  supportPath: string,
  input: { id?: string; name: string; config: Config; art?: import("./types.ts").Art },
  expectedRev?: number,
): Promise<{ catalog: Catalog; preset: Preset }> {
  const { catalog, result } = await mutateCatalog(
    supportPath,
    (current) => {
      const existing = input.id ? current.presets.find((p) => p.id === input.id) : undefined;
      const missingCats = findMissingCategoryIds(input.config.categoryIds, current.categories);
      if (missingCats.length > 0) {
        throw new ValidationError(`Referenced focus categories no longer exist: ${missingCats.join(", ")}`);
      }

      const validated = validatePreset({
        id: existing ? existing.id : randomUUID(),
        name: input.name,
        config: input.config,
        ...(input.art ? { art: input.art } : {}),
      });

      assertUniqueName(current.presets, validated.name, existing ? existing.id : null, "Preset");

      const presets = existing
        ? current.presets.map((p) => (p.id === existing.id ? validated : p))
        : [...current.presets, validated];

      return { catalog: { ...current, presets }, result: validated };
    },
    expectedRev,
  );
  return { catalog, preset: result };
}

export async function deletePreset(supportPath: string, presetId: string, expectedRev?: number): Promise<Catalog> {
  const { catalog } = await mutateCatalog(
    supportPath,
    (current) => {
      if (!current.presets.some((p) => p.id === presetId)) {
        throw new ValidationError("Preset not found");
      }
      return {
        catalog: { ...current, presets: current.presets.filter((p) => p.id !== presetId) },
        result: undefined,
      };
    },
    expectedRev,
  );
  return catalog;
}

export async function saveHook(
  supportPath: string,
  input: Omit<Hook, "id"> & { id?: string },
  expectedRev?: number,
): Promise<{ catalog: Catalog; hook: Hook }> {
  const { catalog, result } = await mutateCatalog(
    supportPath,
    (current) => {
      const existing = input.id ? current.hooks.find((h) => h.id === input.id) : undefined;
      const validated = validateHook({
        id: existing ? existing.id : randomUUID(),
        name: input.name,
        enabled: input.enabled,
        event: input.event,
        target: input.target,
      });

      assertUniqueName(current.hooks, validated.name, existing ? existing.id : null, "Hook");

      const hooks = existing
        ? current.hooks.map((h) => (h.id === existing.id ? validated : h))
        : [...current.hooks, validated];

      return { catalog: { ...current, hooks }, result: validated };
    },
    expectedRev,
  );
  return { catalog, hook: result };
}

export async function setHookEnabled(
  supportPath: string,
  hookId: string,
  enabled: boolean,
  expectedRev?: number,
): Promise<Catalog> {
  const { catalog } = await mutateCatalog(
    supportPath,
    (current) => {
      const found = current.hooks.some((h) => h.id === hookId);
      if (!found) throw new ValidationError("Hook not found");
      return {
        catalog: {
          ...current,
          hooks: current.hooks.map((h) => (h.id === hookId ? { ...h, enabled } : h)),
        },
        result: undefined,
      };
    },
    expectedRev,
  );
  return catalog;
}

export async function deleteHook(supportPath: string, hookId: string, expectedRev?: number): Promise<Catalog> {
  const { catalog } = await mutateCatalog(
    supportPath,
    (current) => {
      if (!current.hooks.some((h) => h.id === hookId)) {
        throw new ValidationError("Hook not found");
      }
      return {
        catalog: { ...current, hooks: current.hooks.filter((h) => h.id !== hookId) },
        result: undefined,
      };
    },
    expectedRev,
  );
  return catalog;
}
