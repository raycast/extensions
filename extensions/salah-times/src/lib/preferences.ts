import { getPreferenceValues } from "@raycast/api";

export type Prefs = {
  city?: string;
  calculationMethod: string;
  asrMethod: "standard" | "hanafi";
  prayerNames: "transliteration" | "arabic" | "both";
  afterIsha: "fajr" | "lastThird";
  ramadanMode: boolean;
  hijriAdjustment: string;
};

export function getPrefs(): Prefs {
  return getPreferenceValues<Prefs>();
}
