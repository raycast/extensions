import { environment } from "@raycast/api";
import { executeSQL, usePromise } from "@raycast/utils";
import { createHash } from "crypto";
import { existsSync, mkdirSync, writeFileSync } from "fs";
import { copyFile, mkdir } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

const FAVICON_DIRECTORY = join(environment.supportPath, "favicons");

/** Icon file per origin, undefined when the origin has none; a command launch reads a single profile. */
const loadedFavicons = new Map<string, string | undefined>();

let copiedDatabase: Promise<string> | undefined;

/** One copy per launch: an open browser locks the original, and each query would copy it again. */
async function copyDatabase(profile: string): Promise<string> {
  const directory = join(tmpdir(), environment.extensionName);
  const copy = join(directory, "favicons.db");
  await mkdir(directory, { recursive: true });
  await copyFile(join(profile, "Favicons"), copy);
  return copy;
}

const sqlText = (text: string) => `'${text.replace(/'/g, "''")}'`;

/** Largest icon per origin from the profile's own database, saved as image files. */
async function loadFavicons(profile: string, origins: string[]): Promise<Record<string, string | undefined>> {
  const missingOrigins = origins.filter((origin) => !loadedFavicons.has(origin));
  if (missingOrigins.length > 0) {
    copiedDatabase ??= copyDatabase(profile);
    // A page_url range uses the index, unlike LIKE ("0" sorts right after "/").
    const queries = missingOrigins.map(
      (origin) => `SELECT * FROM (SELECT ${sqlText(origin)} AS origin, hex(image_data) AS data
        FROM favicon_bitmaps WHERE icon_id IN (SELECT icon_id FROM icon_mapping
          WHERE page_url >= ${sqlText(origin + "/")} AND page_url < ${sqlText(origin + "0")})
        ORDER BY width DESC LIMIT 1)`,
    );
    const rows = await executeSQL<{ origin: string; data: string }>(await copiedDatabase, queries.join(" UNION ALL "));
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
