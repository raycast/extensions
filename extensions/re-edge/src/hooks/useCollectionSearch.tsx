import * as fs from "fs";
import { useSQL } from "@raycast/utils";
import { HistoryEntry, SearchResult } from "../types/interfaces";
import { getCollectionsDbPath } from "../utils/pathUtils";
import { useIsAppInstalled } from "./useIsAppInstalled";

const escapeSql = (value: string) => value.replace(/'/g, "''");

const whereClauses = (tableTitle: string, terms: string[]) => {
  const filtered = terms.map((t) => t.trim()).filter(Boolean);
  if (filtered.length === 0) return "1 = 1";
  return filtered.map((t) => `${tableTitle}.title LIKE '%${escapeSql(t)}%'`).join(" AND ");
};

const getCollectionQuery = (table: string, dateField: string, terms: string[]) =>
  `SELECT CAST(id AS TEXT) as id,
          source as url,
          title,
          ${dateField} as lastVisited
   FROM ${table}
   WHERE ${whereClauses(table, terms)}
   ORDER BY ${dateField} DESC LIMIT 50;`;

function extractCollectionUrl(rawSource: string): string {
  try {
    const parsed = JSON.parse(rawSource);
    return typeof parsed?.url === "string" ? parsed.url : "";
  } catch {
    return typeof rawSource === "string" && /^https?:\/\//i.test(rawSource) ? rawSource : "";
  }
}

export function useCollectionSearch(profile: string, query?: string): SearchResult<HistoryEntry> {
  const terms = query ? query.trim().split(/\s+/) : [];
  const queries = getCollectionQuery("items", "date_modified", terms);
  const dbPath = getCollectionsDbPath(profile);
  const { isInstalled, errorView: notInstalledView } = useIsAppInstalled();
  const dbExists = fs.existsSync(dbPath);

  const { data, isLoading, error, permissionView, revalidate } = useSQL<HistoryEntry>(dbPath, queries, {
    execute: isInstalled && dbExists,
  });

  if (!isInstalled) {
    return { isLoading: false, data: [], errorView: notInstalledView };
  }

  if (!dbExists) {
    return { isLoading: false, data: [], revalidate };
  }

  return {
    data: data?.map((d) => ({ ...d, url: extractCollectionUrl(d.url) })).filter((d) => d.url.length > 0),
    isLoading,
    error,
    errorView: permissionView,
    revalidate,
  };
}
