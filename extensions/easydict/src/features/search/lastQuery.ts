/* Copyright (c) 2022~present by tisfeng, maxchang3, All Rights Reserved. */

import { Cache } from "@raycast/api";

import type { LanguageCode } from "@/core/language/types";
import { isLanguageCode } from "@/core/language/utils";
import { logWarn } from "@/shared/logger";
import { isRecord } from "@/shared/validation";

import type { SearchLaunchInput } from "./launchContext";

const cache = new Cache({ namespace: "search-word" });
const key = "last-query-state";

export const LAST_QUERY_TTL_MS = 30 * 60 * 1_000;
const MAX_LAST_QUERY_BYTES = 64 * 1024;

export function getLastQuery(): SearchLaunchInput | undefined {
  try {
    const stored = cache.get(key);
    if (stored === undefined) return undefined;

    const entry: unknown = JSON.parse(stored);
    if (
      !isRecord(entry) ||
      typeof entry.text !== "string" ||
      entry.text.length === 0 ||
      typeof entry.expiresAt !== "number" ||
      !Number.isFinite(entry.expiresAt) ||
      entry.expiresAt <= Date.now()
    ) {
      clearLastQuery();
      return undefined;
    }

    const { text, manualTargetLanguage } = entry;
    return isLanguageCode(manualTargetLanguage) ? { text, manualTargetLanguage } : { text };
  } catch (error) {
    clearLastQuery();
    // Avoid logging SyntaxError messages verbatim, as Node includes a snippet of the raw JSON input.
    const reason = error instanceof SyntaxError ? error.name : String(error);
    logWarn("LastQuery", `failed to read last query: ${reason}`);
    return undefined;
  }
}

export function setLastQuery(text: string, manualTargetLanguage?: LanguageCode) {
  if (!text) {
    clearLastQuery();
    return;
  }

  try {
    const serialized = JSON.stringify({
      text,
      manualTargetLanguage,
      expiresAt: Date.now() + LAST_QUERY_TTL_MS,
    });
    if (Buffer.byteLength(serialized, "utf8") > MAX_LAST_QUERY_BYTES) {
      clearLastQuery();
      return;
    }
    cache.set(key, serialized);
  } catch (error) {
    logWarn("LastQuery", `failed to write last query: ${String(error)}`);
  }
}

export function clearLastQuery() {
  try {
    cache.remove(key);
  } catch (error) {
    logWarn("LastQuery", `failed to clear last query: ${String(error)}`);
  }
}
