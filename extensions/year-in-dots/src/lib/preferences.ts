import { getPreferenceValues } from "@raycast/api";
import type { WeekStandard } from "./date-progress";

export function getWeekStandard(): WeekStandard {
  return getPreferenceValues<Preferences>().weekStandard === "us" ? "us" : "iso";
}
