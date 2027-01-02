import { getPreferenceValues } from "@raycast/api";

interface RawPreferences {
  conferenceDomains?: string;
  calendarNames?: string;
  eventTimeThresholdMins?: string;
  timeSystem?: string;
  useDirectZoom?: boolean;
  useDirectMsteams?: boolean;
  useDirectGmeet?: boolean;
  gmeetAppName?: string;
  useIcalBuddy?: boolean;
}

export interface Prefs {
  conferenceDomains: string[];
  calendarNames: string[];
  eventTimeThresholdMins: number;
  timeSystem: "12-hour" | "24-hour";
  useDirectZoom: boolean;
  useDirectMsteams: boolean;
  useDirectGmeet: boolean;
  gmeetAppName: string;
  useIcalBuddy: boolean;
}

const DEFAULT_THRESHOLD_MINS = 20;
// Keep in sync with the "conferenceDomains" default in package.json
export const DEFAULT_CONFERENCE_DOMAINS = [
  "*.zoom.us",
  "zoom.us",
  "meet.google.com",
  "hangouts.google.com",
  "teams.microsoft.com",
  "app.slack.com",
  "gotomeeting.com",
  "*.gotomeeting.com",
  "webex.com",
  "*.webex.com",
  "uberconference.com",
];

// Split a comma- or newline-separated string into a list of trimmed values
export function convertStrToList(value: string | undefined): string[] {
  return (value ?? "")
    .split(/\s*(?:,|\n)\s*/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function getPrefs(): Prefs {
  const raw = getPreferenceValues<RawPreferences>();
  const threshold = Number.parseInt(raw.eventTimeThresholdMins ?? "", 10);
  const conferenceDomains = convertStrToList(raw.conferenceDomains);
  return {
    conferenceDomains: conferenceDomains.length > 0 ? conferenceDomains : DEFAULT_CONFERENCE_DOMAINS,
    calendarNames: convertStrToList(raw.calendarNames),
    eventTimeThresholdMins: Number.isFinite(threshold) && threshold >= 0 ? threshold : DEFAULT_THRESHOLD_MINS,
    timeSystem: raw.timeSystem === "24-hour" ? "24-hour" : "12-hour",
    useDirectZoom: raw.useDirectZoom ?? true,
    useDirectMsteams: raw.useDirectMsteams ?? true,
    useDirectGmeet: raw.useDirectGmeet ?? true,
    gmeetAppName: raw.gmeetAppName?.trim() || "Google Meet",
    useIcalBuddy: raw.useIcalBuddy ?? false,
  };
}
