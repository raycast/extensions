import { getPreferenceValues } from "@raycast/api";
import { isBankId } from "./banks";
import { normalizeCode } from "./currency";
import { BankId } from "./types";

export interface CommonPreferences {
  bank: BankId;
  currency: string;
  /** Small Notes: use the below-50 buying rate, only where the bank config allows it. */
  smallNote: boolean;
}

/** Extension-wide preferences, validated so a stale or hand-edited value can't break a command. */
export function commonPreferences(): CommonPreferences {
  const prefs = getPreferenceValues<Preferences>();
  return {
    bank: isBankId(prefs.bank) ? prefs.bank : "NRB",
    currency: normalizeCode(prefs.currency ?? "") || "USD",
    smallNote: prefs.smallNote === true,
  };
}

/** Parses a comma/space separated list of currency codes, de-duplicated, in order. */
export function parseCodeList(text: string | undefined): string[] {
  const codes = (text ?? "")
    .split(/[\s,;]+/)
    .map(normalizeCode)
    .filter(Boolean);
  return [...new Set(codes)];
}
