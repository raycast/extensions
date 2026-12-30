import { executeSQL } from "@raycast/utils";
import fs from "fs";
import os from "os";
import path from "path";

const EDGE_BASE = path.join(os.homedir(), "Library", "Application Support", "Microsoft Edge");

export interface FaviconLookup {
  resolve(url: string, profileDir?: string): string | undefined;
}

interface SerializedProfileIndex {
  exact: Record<string, string>;
  origin: Record<string, string>;
  host: Record<string, string>;
}

interface SerializedFaviconCache {
  profiles: Record<string, SerializedProfileIndex>;
  global: SerializedProfileIndex;
}

interface BitmapRow {
  icon_id: number;
  hex_data: string;
}

interface MappingRow {
  page_url: string;
  icon_id: number;
}

function safeName(s: string): string {
  return s.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function parseUrlParts(raw: string): { noHash: string; origin: string; host: string } | null {
  try {
    const u = new URL(raw);
    const noHash = `${u.origin}${u.pathname}${u.search}`;
    return { noHash, origin: u.origin, host: u.hostname.toLowerCase() };
  } catch {
    return null;
  }
}

function buildLookupFromSerialized(data: SerializedFaviconCache): FaviconLookup {
  return {
    resolve(url: string, profileDir?: string): string | undefined {
      if (!url) return undefined;
      const parts = parseUrlParts(url);

      if (profileDir) {
        const idx = data.profiles[profileDir];
        if (idx) {
          const hit =
            idx.exact[url] || (parts && (idx.exact[parts.noHash] || idx.origin[parts.origin] || idx.host[parts.host]));
          if (hit) return hit;
        }
      }

      const g = data.global;
      return (
        g.exact[url] || (parts && (g.exact[parts.noHash] || g.origin[parts.origin] || g.host[parts.host])) || undefined
      );
    },
  };
}

/**
 * Synchronously load the cached favicon lookup index so Frame 0 renders real
 * icons immediately with zero fallback-icon flicker.
 */
export function loadCachedFaviconsSync(supportPath: string): FaviconLookup | null {
  try {
    const indexPath = path.join(supportPath, "edge-favicons", "index.json");
    if (!fs.existsSync(indexPath)) return null;
    const data = JSON.parse(fs.readFileSync(indexPath, "utf8")) as SerializedFaviconCache;
    if (!data || !data.global || !data.profiles) return null;
    return buildLookupFromSerialized(data);
  } catch {
    return null;
  }
}

async function syncProfileFavicons(
  profileDir: string,
  cacheDir: string,
): Promise<{ index: SerializedProfileIndex; changed: boolean }> {
  const empty: SerializedProfileIndex = { exact: {}, origin: {}, host: {} };
  const dbPath = path.join(EDGE_BASE, profileDir, "Favicons");
  if (!fs.existsSync(dbPath)) return { index: empty, changed: false };

  const prefix = safeName(profileDir);
  const metaPath = path.join(cacheDir, `${prefix}.meta.json`);
  const stat = fs.statSync(dbPath);
  let needExport = true;

  try {
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as { mtimeMs?: number };
      if (meta.mtimeMs === stat.mtimeMs) {
        needExport = false;
      }
    }
  } catch {
    needExport = true;
  }

  const indexPath = path.join(cacheDir, "index.json");
  if (!needExport && fs.existsSync(indexPath)) {
    try {
      const cached = JSON.parse(fs.readFileSync(indexPath, "utf8")) as SerializedFaviconCache;
      if (cached.profiles?.[profileDir]) {
        return { index: cached.profiles[profileDir], changed: false };
      }
    } catch {
      needExport = true;
    }
  }

  const index: SerializedProfileIndex = { exact: {}, origin: {}, host: {} };
  const snapshotPath = path.join(cacheDir, `${prefix}.Favicons.tmp`);

  try {
    // Copy to a temporary snapshot so executeSQL never contends with a live Edge lock.
    fs.copyFileSync(dbPath, snapshotPath);

    if (needExport) {
      const bmpSql = `
        SELECT b.icon_id AS icon_id, hex(b.image_data) AS hex_data
        FROM favicon_bitmaps b
        INNER JOIN (
          SELECT icon_id, MAX(width) AS max_w
          FROM favicon_bitmaps
          WHERE image_data IS NOT NULL AND length(image_data) > 0
          GROUP BY icon_id
        ) m ON b.icon_id = m.icon_id AND b.width = m.max_w
        GROUP BY b.icon_id;
      `;
      const bitmaps = await executeSQL<BitmapRow>(snapshotPath, bmpSql);
      for (const row of bitmaps) {
        if (!row.hex_data) continue;
        const filePath = path.join(cacheDir, `${prefix}_${row.icon_id}.png`);
        try {
          fs.writeFileSync(filePath, Buffer.from(row.hex_data, "hex"));
        } catch {
          // Ignore individual write errors
        }
      }
    }

    const mappings = await executeSQL<MappingRow>(
      snapshotPath,
      "SELECT page_url, icon_id FROM icon_mapping WHERE icon_id IS NOT NULL;",
    );

    const existingFiles = new Set<string>();
    for (const f of fs.readdirSync(cacheDir)) {
      if (f.startsWith(`${prefix}_`) && f.endsWith(".png")) {
        existingFiles.add(f);
      }
    }

    for (const row of mappings) {
      if (!row.page_url) continue;
      const fileName = `${prefix}_${row.icon_id}.png`;
      if (!existingFiles.has(fileName)) continue;
      const filePath = path.join(cacheDir, fileName);

      if (!index.exact[row.page_url]) index.exact[row.page_url] = filePath;
      const parts = parseUrlParts(row.page_url);
      if (parts) {
        if (!index.exact[parts.noHash]) index.exact[parts.noHash] = filePath;
        if (!index.origin[parts.origin]) index.origin[parts.origin] = filePath;
        if (parts.host && !index.host[parts.host]) index.host[parts.host] = filePath;
      }
    }

    // Only persist mtime after both bitmap export and mapping queries succeed.
    if (needExport) {
      try {
        fs.writeFileSync(metaPath, JSON.stringify({ mtimeMs: stat.mtimeMs }));
      } catch {
        // Ignore metadata write error
      }
    }

    return { index, changed: true };
  } catch {
    // Do not cache failed loads; preserve previous index if present and retry next time.
    return { index: empty, changed: false };
  } finally {
    try {
      if (fs.existsSync(snapshotPath)) fs.unlinkSync(snapshotPath);
    } catch {
      // Ignore cleanup error
    }
  }
}

export async function loadEdgeFavicons(
  profileDirs: string[],
  supportPath: string,
): Promise<{ lookup: FaviconLookup; changed: boolean }> {
  const cacheDir = path.join(supportPath, "edge-favicons");
  fs.mkdirSync(cacheDir, { recursive: true });

  const uniqueDirs = Array.from(new Set(profileDirs.length > 0 ? profileDirs : ["Default"]));
  const results = await Promise.all(
    uniqueDirs.map(async (dir) => ({ dir, ...(await syncProfileFavicons(dir, cacheDir)) })),
  );

  const anyChanged = results.some((r) => r.changed);
  const indexPath = path.join(cacheDir, "index.json");

  const serialized: SerializedFaviconCache = {
    profiles: {},
    global: { exact: {}, origin: {}, host: {} },
  };

  for (const { dir, index } of results) {
    serialized.profiles[dir] = index;
    for (const [k, v] of Object.entries(index.exact)) {
      if (!serialized.global.exact[k]) serialized.global.exact[k] = v;
    }
    for (const [k, v] of Object.entries(index.origin)) {
      if (!serialized.global.origin[k]) serialized.global.origin[k] = v;
    }
    for (const [k, v] of Object.entries(index.host)) {
      if (!serialized.global.host[k]) serialized.global.host[k] = v;
    }
  }

  if (anyChanged) {
    try {
      fs.writeFileSync(indexPath, JSON.stringify(serialized), "utf8");
    } catch {
      // Ignore cache write errors
    }
  }

  return { lookup: buildLookupFromSerialized(serialized), changed: anyChanged };
}
