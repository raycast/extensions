import { environment } from "@raycast/api";
import { executeSQL, usePromise } from "@raycast/utils";
import { createHash } from "crypto";
import { existsSync, mkdirSync, writeFileSync } from "fs";
import { copyFile, mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

const FAVICON_DIRECTORY = join(environment.supportPath, "favicons");

/** Icon file per origin, undefined when the origin has none; a command launch reads a single profile. */
const loadedFavicons = new Map<string, string | undefined>();

/** An open browser locks the original, so the query runs on a temporary copy. */
async function queryFavicons<Row>(profile: string, query: string): Promise<Row[]> {
  const directory = await mkdtemp(join(tmpdir(), `${environment.extensionName}-`));
  try {
    const copy = join(directory, "favicons.db");
    await copyFile(join(profile, "Favicons"), copy);
    return await executeSQL<Row>(copy, query);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const sqlText = (text: string) => `'${text.replace(/'/g, "''")}'`;

/** Largest icon per origin from the profile's own database, saved as image files. */
async function loadFavicons(profile: string, origins: string[]): Promise<Record<string, string | undefined>> {
  const missingOrigins = origins.filter((origin) => !loadedFavicons.has(origin));
  if (missingOrigins.length > 0) {
    // A page_url range uses the index, unlike LIKE ("0" sorts right after "/").
    const queries = missingOrigins.map(
      (origin) => `SELECT * FROM (SELECT ${sqlText(origin)} AS origin, hex(image_data) AS data
        FROM favicon_bitmaps WHERE icon_id IN (SELECT icon_id FROM icon_mapping
          WHERE page_url >= ${sqlText(origin + "/")} AND page_url < ${sqlText(origin + "0")})
        ORDER BY width DESC LIMIT 1)`,
    );
    const rows = await queryFavicons<{ origin: string; data: string }>(profile, queries.join(" UNION ALL "));
    mkdirSync(FAVICON_DIRECTORY, { recursive: true });
    missingOrigins.forEach((origin) => loadedFavicons.set(origin, undefined));
    rows.forEach(({ origin, data }) => loadedFavicons.set(origin, saveFavicon(data)));
  }
  return Object.fromEntries(origins.map((origin) => [origin, loadedFavicons.get(origin)]));
}

function saveFavicon(hexData: string): string {
  const file = join(FAVICON_DIRECTORY, `${createHash("sha1").update(hexData).digest("hex")}.png`);
  if (!existsSync(file)) writeFileSync(file, Buffer.from(hexData, "hex"));
  return file;
}

export function useLocalFavicons(profile: string | undefined, origins: string[]): Record<string, string | undefined> {
  const { data } = usePromise(loadFavicons, [profile ?? "", origins], {
    execute: !!profile && origins.length > 0,
    onError: () => undefined, // Icons are cosmetic, the generic one stays.
  });
  return data ?? {};
}
