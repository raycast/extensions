import { ApiMode, Preferences } from "./types";

export interface ResolvedPreferences {
  apiMode: ApiMode;
  searchLimit: number;
  allowInsecureLoopback: boolean;
}

export function resolvePreferences(raw: Preferences): ResolvedPreferences {
  const apiMode: ApiMode = raw.apiMode === "json2" || raw.apiMode === "jsonrpc" ? raw.apiMode : "auto";
  const parsed = Number(raw.searchLimit);
  const searchLimit = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 200) : 50;
  return { apiMode, searchLimit, allowInsecureLoopback: raw.allowInsecureLoopback === true };
}
