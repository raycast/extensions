import { getPreferenceValues, launchCommand, LaunchType, showHUD } from "@raycast/api";
import { Calendar } from "./utils";

export function selectedCalendar(): Calendar {
  return getPreferenceValues<Preferences>().calendar === "diyanet" ? "diyanet" : "ummalqura";
}

export function openDays() {
  return openView("islamic-days");
}

export async function openView(
  name: "islamic-days" | "convert-date" | "gregorian-to-hijri" | "hijri-calendar" | "show-today",
) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch {
    await showHUD("Could not open command. Check Raycast Settings.");
  }
}
