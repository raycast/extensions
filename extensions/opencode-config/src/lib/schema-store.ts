import fs from "node:fs/promises";
import path from "node:path";
import { SCHEMA_URLS } from "./config-file";
import type { RootSchema } from "./schema";

/**
 * Loads the OpenCode schemas: a fresh cached copy if there is one, otherwise the latest from
 * opencode.ai, otherwise the copy bundled with the extension (always available offline).
 */

export type SchemaKind = keyof typeof SCHEMA_URLS;

const BUNDLED_FILES: Record<SchemaKind, string> = {
  opencode: path.join("schema", "config.json"),
  cli: path.join("schema", "cli.json"),
};

export interface LoadSchemaOptions {
  /** Raycast `environment.assetsPath`. */
  assetsPath: string;
  /** Folder for downloaded schemas, e.g. `environment.supportPath/schema`. */
  cacheDir: string;
  /** How long a downloaded schema is trusted before refreshing. Default: 24 hours. */
  maxAgeMs?: number;
  /** Skip the network entirely. */
  offline?: boolean;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export interface LoadedSchema {
  schema: RootSchema;
  source: "remote" | "cache" | "bundled";
  updatedAt?: Date;
}

function looksLikeSchema(value: unknown): value is RootSchema {
  return Boolean(value && typeof value === "object" && "properties" in (value as object));
}

async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(file, "utf8"));
}

export async function loadSchema(kind: SchemaKind, options: LoadSchemaOptions): Promise<LoadedSchema> {
  const now = options.now ?? Date.now;
  const maxAge = options.maxAgeMs ?? 24 * 60 * 60 * 1000;
  const cacheFile = path.join(options.cacheDir, `${kind}.json`);

  let cached: LoadedSchema | undefined;
  try {
    const [stat, value] = await Promise.all([fs.stat(cacheFile), readJson(cacheFile)]);
    if (looksLikeSchema(value)) cached = { schema: value, source: "cache", updatedAt: stat.mtime };
  } catch {
    // No usable cache.
  }
  if (cached?.updatedAt && now() - cached.updatedAt.getTime() < maxAge) return cached;

  if (!options.offline) {
    try {
      const fetchImpl = options.fetchImpl ?? fetch;
      const response = await fetchImpl(SCHEMA_URLS[kind], { signal: AbortSignal.timeout(4000) });
      if (response.ok) {
        const value: unknown = await response.json();
        if (looksLikeSchema(value)) {
          await fs.mkdir(options.cacheDir, { recursive: true });
          await fs.writeFile(cacheFile, JSON.stringify(value), "utf8");
          return { schema: value, source: "remote", updatedAt: new Date(now()) };
        }
      }
    } catch {
      // Offline or opencode.ai unreachable: fall back below.
    }
  }

  if (cached) return cached;
  const bundled = await readJson(path.join(options.assetsPath, BUNDLED_FILES[kind]));
  if (!looksLikeSchema(bundled)) throw new Error(`Bundled ${kind} schema is missing or invalid.`);
  return { schema: bundled, source: "bundled" };
}
