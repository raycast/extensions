import { getPreferenceValues } from "@raycast/api";
import { optionsFrom, type RomanDateOptions } from "./roman-calendar";
export { formatCivilDate } from "./roman-calendar";

export function getRomanDateOptions(overrides: Partial<RomanDateOptions> = {}): RomanDateOptions {
  return { ...optionsFrom(getPreferenceValues<Preferences>()), ...overrides };
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
