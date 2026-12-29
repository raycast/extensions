import { environment } from "@raycast/api";
import { executeSQL, usePromise } from "@raycast/utils";
import { createHash } from "crypto";
import { existsSync, mkdirSync, writeFileSync } from "fs";
import { join } from "path";

const FAVICON_DIRECTORY = join(environment.supportPath, "favicons");

const sqlText = (text: string) => `'${text.replace(/'/g, "''")}'`;

/** Largest icon per origin from the profile's own database, cached as image files. */
async function loadFavicons(profile: string, origins: string[]): Promise<Record<string, string>> {
  const database = join(profile, "Favicons");
  if (!existsSync(database)) return {};
  // A page_url range uses the index, unlike LIKE ("0" sorts right after "/").
  const queries = origins.map(
    (origin) => `SELECT * FROM (SELECT ${sqlText(origin)} AS origin,
        b.id || '-' || (b.last_updated / 1000000) AS key, hex(b.image_data) AS data
      FROM icon_mapping m JOIN favicon_bitmaps b ON b.icon_id = m.icon_id
      WHERE m.page_url >= ${sqlText(origin + "/")} AND m.page_url < ${sqlText(origin + "0")}
      ORDER BY b.width DESC LIMIT 1)`,
  );
  const rows = await executeSQL<{ origin: string; key: string; data: string }>(database, queries.join(" UNION ALL "));
  // Icon ids repeat across profiles.
  const profileHash = createHash("sha1").update(profile).digest("hex").slice(0, 8);
  mkdirSync(FAVICON_DIRECTORY, { recursive: true });
  return Object.fromEntries(
    rows.map(({ origin, key, data }) => {
      const file = join(FAVICON_DIRECTORY, `${profileHash}-${key}.png`);
      if (!existsSync(file)) writeFileSync(file, Buffer.from(data, "hex"));
      return [origin, file];
    }),
  );
}

export function useLocalFavicons(profile: string | undefined, origins: string[]): Record<string, string> {
  const { data } = usePromise(loadFavicons, [profile ?? "", origins], {
    execute: !!profile && origins.length > 0,
    onError: () => undefined, // Icons are cosmetic, the generic one stays.
  });
  return data ?? {};
}
