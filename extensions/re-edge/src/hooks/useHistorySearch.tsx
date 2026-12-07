import * as fs from "fs";
import { useSQL } from "@raycast/utils";
import { NoHistoryError } from "../components/error/NoHistoryError";
import { HistoryEntry, SearchResult } from "../types/interfaces";
import { getHistoryDbPath } from "../utils/pathUtils";
import { useIsAppInstalled } from "./useIsAppInstalled";

const escapeSql = (value: string) => value.replace(/'/g, "''");

const whereClauses = (tableTitle: string, terms: string[]) => {
  const filtered = terms.map((t) => t.trim()).filter(Boolean);
  if (filtered.length === 0) return "1 = 1";
  return filtered
    .map((t) => {
      const safe = escapeSql(t);
      return `(${tableTitle}.title LIKE '%${safe}%' OR ${tableTitle}.url LIKE '%${safe}%')`;
    })
    .join(" AND ");
};

const getHistoryQuery = (table: string, dateField: string, terms: string[]) =>
  `SELECT CAST(id AS TEXT) as id,
          url,
          title,
          datetime(${dateField} / 1000000 + strftime('%s', '1601-01-01'), 'unixepoch', 'localtime') as lastVisited
   FROM ${table}
   WHERE ${whereClauses(table, terms)}
   ORDER BY ${dateField} DESC LIMIT 50;`;

export function useHistorySearch(profile: string, query?: string): SearchResult<HistoryEntry> {
  const terms = query ? query.trim().split(/\s+/) : [];
  const queries = getHistoryQuery("urls", "last_visit_time", terms);
  const dbPath = getHistoryDbPath(profile);
  const { errorView } = useIsAppInstalled();
  const dbExists = fs.existsSync(dbPath);

  const { data, isLoading, permissionView, revalidate } = useSQL<HistoryEntry>(dbPath, queries, {
    execute: !errorView && dbExists,
  });

  if (errorView) {
    return { isLoading: false, data: [], errorView };
  }

  if (!dbExists) {
    return { isLoading: false, data: [], errorView: <NoHistoryError /> };
  }

  return {
    data,
    isLoading,
    errorView: permissionView,
    revalidate,
  };
}
