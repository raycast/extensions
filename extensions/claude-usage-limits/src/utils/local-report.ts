import { join } from "path";
import { environment } from "@raycast/api";
import { readLocalUsage } from "./local-usage";

/** Claude Code's usage from this Mac's logs, sharing one index across every command. */
export const getLocalUsage = () => readLocalUsage(join(environment.supportPath, "claude-log-index.json"));

/** Keeps rows whose key (a date or month) falls in an optional YYYYMMDD range. */
export const inRange = <T>(rows: T[], key: (row: T) => string, since?: string, until?: string) =>
  rows.filter((row) => {
    const value = key(row).replace(/-/g, "");
    return (!since || value >= since.slice(0, value.length)) && (!until || value <= until.slice(0, value.length));
  });
