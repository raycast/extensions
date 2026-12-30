import * as fs from "fs";
import * as api from "@raycast/api";
import { useSQL } from "@raycast/utils";
import { handleErrorToastAction } from "../util/handleErrorToastAction";
import { useState, useEffect } from "react";
import { HistoryEntry, SearchResult } from "../interfaces";
import { getHistoryDbPath, getProfilesPermissionError } from "../util";
import { FullDiskAccessError, NotInstalledError } from "../components";
import { parseSearchQuery } from "../util/search-parser";

const PERMISSION_REASON = "This is required to search your Google Chrome history.";

const whereClauses = (tableTitle: string, includeTerms: string[], excludeTerms: string[]) => {
  // Escape single quotes to prevent SQL injection
  const escapeSql = (str: string) => str.replace(/'/g, "''");
  const includeClauses = includeTerms.map(
    (t) => `(${tableTitle}.title LIKE '%${escapeSql(t)}%' OR ${tableTitle}.url LIKE '%${escapeSql(t)}%')`,
  );
  const excludeClauses = excludeTerms.map(
    (t) => `NOT (${tableTitle}.title LIKE '%${escapeSql(t)}%' OR ${tableTitle}.url LIKE '%${escapeSql(t)}%')`,
  );

  const allClauses = [...includeClauses, ...excludeClauses];
  return allClauses.length > 0 ? allClauses.join(" AND ") : "1=1";
};

/**
 * Generates a query to search the history for a list of terms.
 * Supports both include and exclude terms.
 *
 * Using `last_visit_time > 0` to filter out bookmarks.
 */
const getHistoryQuery = (table: string, date_field: string, includeTerms: string[], excludeTerms: string[]) =>
  `SELECT id,
            url,
            title,
            datetime(${date_field} /
                     1000000 +
                     (strftime('%s', '1601-01-01')),
                     'unixepoch',
                     'localtime') as lastVisited
     FROM ${table}
     WHERE ${whereClauses(table, includeTerms, excludeTerms)}
     AND last_visit_time > 0
     ORDER BY ${date_field} DESC LIMIT 30;`;

const searchHistory = (profile: string, query?: string): SearchResult<HistoryEntry> => {
  const parsedQuery = parseSearchQuery(query || "");
  const queries = getHistoryQuery("urls", "last_visit_time", parsedQuery.includeTerms, parsedQuery.excludeTerms);
  const dbPath = getHistoryDbPath(profile);

  const dbExists = fs.existsSync(dbPath);

  const [retryWaiting, setRetryWaiting] = useState(false);
  const [retryTimes, setRetryTimes] = useState(0);
  const [retryTimer, setRetryTimer] = useState<NodeJS.Timeout | null>(null);
  useEffect(() => {
    return () => {
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [retryTimer]);

  const { data, isLoading, permissionView, revalidate } = useSQL<HistoryEntry>(dbPath, queries as unknown as string, {
    execute: dbExists,
    permissionPriming: PERMISSION_REASON,
    onData() {
      setRetryWaiting(false);
      setRetryTimes(0);
      setRetryTimer(null);
    },
    onError(error) {
      // In rare cases, we encounter the SQLite error "database disk image is malformed (11)",
      // and manual retries can resolve the issue.
      // We implement an automatic retry here.
      if (retryTimes < 1) {
        setRetryWaiting(true);
        setRetryTimes(retryTimes + 1);
        const timer = setTimeout(() => {
          revalidate();
          clearTimeout(timer);
        }, 1000);
        setRetryTimer(timer);
      } else {
        setRetryWaiting(false);
        setRetryTimes(0);
        setRetryTimer(null);
        // Default error handling copied from useSQL
        if (api.environment.launchType !== api.LaunchType.Background) {
          api.showToast({
            style: api.Toast.Style.Failure,
            title: "Failed to load history",
            message: error.message,
            primaryAction: handleErrorToastAction(error),
          });
        }
      }
    },
  });

  if (!dbExists) {
    const needsFullDiskAccess = Boolean(getProfilesPermissionError());
    return {
      isLoading: false,
      data: [],
      errorView: needsFullDiskAccess ? <FullDiskAccessError description={PERMISSION_REASON} /> : <NotInstalledError />,
      needsFullDiskAccess,
    };
  }

  return {
    data,
    isLoading: isLoading || retryWaiting,
    errorView: permissionView,
    needsFullDiskAccess: Boolean(permissionView),
    revalidate,
  };
};

export function useHistorySearch(profile: string, query?: string): SearchResult<HistoryEntry> {
  return searchHistory(profile, query);
}
