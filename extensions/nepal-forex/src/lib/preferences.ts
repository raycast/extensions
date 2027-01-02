import { getPreferenceValues } from "@raycast/api";
import { normalizeCode } from "./currency";

/** The Primary Currency preference, validated so a stale or hand-edited value can't break a command. */
export function primaryCurrency(): string {
  const { currency } = getPreferenceValues<Preferences>();
  return normalizeCode(currency ?? "") || "USD";
}

/** Parses a comma/space separated list of currency codes, de-duplicated, in order. */
export function parseCodeList(text: string | undefined): string[] {
  const codes = (text ?? "")
    .split(/[\s,;]+/)
    .map(normalizeCode)
    .filter(Boolean);
  return [...new Set(codes)];
}
