import { getPreferenceValues } from "@raycast/api";
import type { WeekStandard } from "./date-progress";

export interface ParsedPreferences {
  dotCount: 10 | 12;
  decimalPlaces: 0 | 1;
  weekStandard: WeekStandard;
}

export function getParsedPreferences(): ParsedPreferences {
  const raw = getPreferenceValues<Preferences>();
  return {
    dotCount: raw.dotCount === "12" ? 12 : 10,
    decimalPlaces: raw.decimalPlaces === "1" ? 1 : 0,
    weekStandard: raw.weekStandard === "us" ? "us" : "iso",
  };
}
