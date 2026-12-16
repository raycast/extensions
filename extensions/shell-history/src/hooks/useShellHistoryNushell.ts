import { useCallback, useMemo } from "react";
import fs from "node:fs";
import os from "node:os";
import { useCachedPromise, useSQL } from "@raycast/utils";
import { Shell } from "../types/types";
import {
  buildNushellSqliteQuery,
  getNushellHistorySource,
  getNushellPlainHistoryFromFile,
  NushellSqliteRow,
  parseNushellSqliteRows,
} from "../utils/shell-utils";

export const useShellHistoryNushell = () => {
  const {
    data: source,
    isLoading: isLoadingSource,
    revalidate: revalidateSource,
  } = useCachedPromise(async () => getNushellHistorySource(), []);

  const sqliteDbPath = source?.type === "sqlite" && fs.existsSync(source.path) ? source.path : undefined;
  const isSqlite = Boolean(sqliteDbPath);
  const plainFilePath = source?.type === "plain" ? source.path : "";
  const isPlain = source?.type === "plain";

  const sqliteQuery = useMemo(() => buildNushellSqliteQuery(), []);

  // useSQL checks existsSync(databasePath) unconditionally in useMemo even when execute is false,
  // so pass an existing directory path as an inactive placeholder when SQLite history is not active.
  const {
    data: sqlRows,
    isLoading: isLoadingSql,
    revalidate: revalidateSql,
    permissionView: sqlPermissionView,
  } = useSQL<NushellSqliteRow>(sqliteDbPath ?? os.tmpdir(), sqliteQuery, {
    execute: isSqlite,
    permissionPriming: "This is required to read your Nushell command history.",
  });

  const {
    data: plainData,
    isLoading: isLoadingPlain,
    revalidate: revalidatePlain,
  } = useCachedPromise((filePath: string) => getNushellPlainHistoryFromFile(filePath), [plainFilePath], {
    execute: isPlain,
  });

  const sqliteData = useMemo(() => {
    if (!isSqlite || !sqlRows) {
      return undefined;
    }
    return parseNushellSqliteRows(sqlRows, Shell.NUSHELL);
  }, [isSqlite, sqlRows]);

  const data = useMemo(() => {
    if (isSqlite) {
      return sqliteData;
    }
    if (isPlain) {
      return plainData;
    }
    if (source?.type === "none") {
      return [];
    }
    return undefined;
  }, [isSqlite, isPlain, source?.type, sqliteData, plainData]);

  const isLoading = isLoadingSource || (isSqlite ? isLoadingSql : isPlain ? isLoadingPlain : false);

  const mutate = useCallback(async () => {
    await revalidateSource();
    const currentSource = getNushellHistorySource();
    if (currentSource.type === "sqlite" && isSqlite && currentSource.path === sqliteDbPath) {
      await revalidateSql();
    } else if (currentSource.type === "plain" && isPlain && currentSource.path === plainFilePath) {
      await revalidatePlain();
    }
  }, [revalidateSource, isSqlite, sqliteDbPath, isPlain, plainFilePath, revalidateSql, revalidatePlain]);

  return {
    data,
    isLoading,
    mutate,
    permissionView: isSqlite ? sqlPermissionView : undefined,
  };
};
