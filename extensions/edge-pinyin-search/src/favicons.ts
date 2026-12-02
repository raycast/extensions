import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);
const EDGE_BASE = path.join(os.homedir(), "Library", "Application Support", "Microsoft Edge");

export interface FaviconLookup {
  resolve(url: string, profileDir?: string): string | undefined;
}

interface ProfileIndex {
  exact: Map<string, string>;
  origin: Map<string, string>;
  host: Map<string, string>;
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

async function querySqlite(dbPath: string, sql: string): Promise<string> {
  const uri = `file://${encodeURI(dbPath)}?mode=ro&immutable=1`;
  const { stdout } = await execFileAsync("/usr/bin/sqlite3", ["-separator", "\t", uri, sql], {
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
}

async function syncProfileFavicons(profileDir: string, cacheDir: string): Promise<ProfileIndex> {
  const index: ProfileIndex = {
    exact: new Map(),
    origin: new Map(),
    host: new Map(),
  };

  const dbPath = path.join(EDGE_BASE, profileDir, "Favicons");
  if (!fs.existsSync(dbPath)) return index;

  const prefix = safeName(profileDir);
  const metaPath = path.join(cacheDir, `${prefix}.meta.json`);
  const stat = fs.statSync(dbPath);
  let needExportBitmaps = true;

  try {
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as { mtimeMs?: number };
      if (meta.mtimeMs === stat.mtimeMs) {
        needExportBitmaps = false;
      }
    }
  } catch {
    needExportBitmaps = true;
  }

  try {
    if (needExportBitmaps) {
      const bmpSql = `
        SELECT b.icon_id, hex(b.image_data)
        FROM favicon_bitmaps b
        INNER JOIN (
          SELECT icon_id, MAX(width) AS max_w
          FROM favicon_bitmaps
          WHERE image_data IS NOT NULL AND length(image_data) > 0
          GROUP BY icon_id
        ) m ON b.icon_id = m.icon_id AND b.width = m.max_w
        GROUP BY b.icon_id;
      `;
      const bmpOut = await querySqlite(dbPath, bmpSql);
      for (const line of bmpOut.split("\n")) {
        if (!line) continue;
        const tabIdx = line.indexOf("\t");
        if (tabIdx <= 0) continue;
        const iconId = line.slice(0, tabIdx);
        const hex = line.slice(tabIdx + 1).trim();
        if (!hex) continue;
        const filePath = path.join(cacheDir, `${prefix}_${iconId}.png`);
        try {
          fs.writeFileSync(filePath, Buffer.from(hex, "hex"));
        } catch {
          // Ignore individual write errors
        }
      }
      try {
        fs.writeFileSync(metaPath, JSON.stringify({ mtimeMs: stat.mtimeMs }));
      } catch {
        // Ignore metadata write error
      }
    }

    const mapOut = await querySqlite(dbPath, "SELECT page_url, icon_id FROM icon_mapping WHERE icon_id IS NOT NULL;");

    const existingFiles = new Set<string>();
    for (const f of fs.readdirSync(cacheDir)) {
      if (f.startsWith(`${prefix}_`) && f.endsWith(".png")) {
        existingFiles.add(f);
      }
    }

    for (const line of mapOut.split("\n")) {
      if (!line) continue;
      const tabIdx = line.lastIndexOf("\t");
      if (tabIdx <= 0) continue;
      const pageUrl = line.slice(0, tabIdx);
      const iconId = line.slice(tabIdx + 1).trim();
      const fileName = `${prefix}_${iconId}.png`;
      if (!existingFiles.has(fileName)) continue;
      const filePath = path.join(cacheDir, fileName);

      if (!index.exact.has(pageUrl)) index.exact.set(pageUrl, filePath);
      const parts = parseUrlParts(pageUrl);
      if (parts) {
        if (!index.exact.has(parts.noHash)) index.exact.set(parts.noHash, filePath);
        if (!index.origin.has(parts.origin)) index.origin.set(parts.origin, filePath);
        if (parts.host && !index.host.has(parts.host)) index.host.set(parts.host, filePath);
      }
    }
  } catch {
    // Gracefully fall back if DB is unreadable
  }

  return index;
}

export async function loadEdgeFavicons(profileDirs: string[], supportPath: string): Promise<FaviconLookup> {
  const cacheDir = path.join(supportPath, "edge-favicons");
  fs.mkdirSync(cacheDir, { recursive: true });

  const perProfile = new Map<string, ProfileIndex>();
  const globalExact = new Map<string, string>();
  const globalOrigin = new Map<string, string>();
  const globalHost = new Map<string, string>();

  const uniqueDirs = Array.from(new Set(profileDirs.length > 0 ? profileDirs : ["Default"]));
  const results = await Promise.all(
    uniqueDirs.map(async (dir) => ({ dir, idx: await syncProfileFavicons(dir, cacheDir) })),
  );

  for (const { dir, idx } of results) {
    perProfile.set(dir, idx);
    for (const [k, v] of idx.exact) if (!globalExact.has(k)) globalExact.set(k, v);
    for (const [k, v] of idx.origin) if (!globalOrigin.has(k)) globalOrigin.set(k, v);
    for (const [k, v] of idx.host) if (!globalHost.has(k)) globalHost.set(k, v);
  }

  return {
    resolve(url: string, profileDir?: string): string | undefined {
      if (!url) return undefined;
      const parts = parseUrlParts(url);

      if (profileDir) {
        const idx = perProfile.get(profileDir);
        if (idx) {
          const hit =
            idx.exact.get(url) ||
            (parts && (idx.exact.get(parts.noHash) || idx.origin.get(parts.origin) || idx.host.get(parts.host)));
          if (hit) return hit;
        }
      }

      return (
        globalExact.get(url) ||
        (parts && (globalExact.get(parts.noHash) || globalOrigin.get(parts.origin) || globalHost.get(parts.host))) ||
        undefined
      );
    },
  };
}
