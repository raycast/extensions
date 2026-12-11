import * as fs from "fs";
import { useSQL } from "@raycast/utils";
import { DownloadEntry, SearchResult } from "../types/interfaces";
import { getHistoryDbPath } from "../utils/pathUtils";
import { useIsAppInstalled } from "./useIsAppInstalled";

const escapeSql = (value: string) => value.replace(/'/g, "''");

const whereClauses = (terms: string[]) => {
  const filtered = terms.map((t) => t.trim()).filter(Boolean);
  if (filtered.length === 0) return "1 = 1";
  return filtered
    .map((t) => {
      const safe = escapeSql(t);
      return `(d.target_path LIKE '%${safe}%' OR d.tab_url LIKE '%${safe}%')`;
    })
    .join(" AND ");
};

const getDownloadsQuery = (terms: string[]) => `
  SELECT CAST(d.id AS TEXT) as id,
         d.target_path as targetPath,
         d.tab_url as tabUrl,
         COALESCE(
           (SELECT url FROM downloads_url_chains c WHERE c.id = d.id ORDER BY chain_index DESC LIMIT 1),
           d.tab_url,
           ''
         ) as sourceUrl,
         d.total_bytes as totalBytes,
         d.state as state,
         d.mime_type as mimeType,
         datetime(d.start_time / 1000000 + strftime('%s', '1601-01-01'), 'unixepoch', 'localtime') as startTime
  FROM downloads d
  WHERE d.target_path IS NOT NULL
    AND d.target_path != ''
    AND ${whereClauses(terms)}
  ORDER BY d.start_time DESC
  LIMIT 50;
`;

export function useDownloadSearch(profile: string, query?: string): SearchResult<DownloadEntry> {
  const terms = query ? query.trim().split(/\s+/) : [];
  const sql = getDownloadsQuery(terms);
  const dbPath = getHistoryDbPath(profile);
  const { isInstalled, errorView: notInstalledView } = useIsAppInstalled();
  const dbExists = fs.existsSync(dbPath);

  const { data, isLoading, error, permissionView, revalidate } = useSQL<DownloadEntry>(dbPath, sql, {
    execute: isInstalled && dbExists,
  });

  if (!isInstalled) {
    return { isLoading: false, data: [], errorView: notInstalledView };
  }

  if (!dbExists) {
    return { isLoading: false, data: [], revalidate };
  }

  return {
    data,
    isLoading,
    error,
    errorView: permissionView,
    revalidate,
  };
}
