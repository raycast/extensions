import { environment } from "@raycast/api";
import { execFile } from "child_process";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { EventDict } from "./event";
import { Prefs } from "./prefs";

const execFileAsync = promisify(execFile);

const ICALBUDDY_PATHS = ["/opt/homebrew/bin/icalBuddy", "/usr/local/bin/icalBuddy"];
// The properties (in order) that icalBuddy must output; changing this order
// breaks the parsing below
const ICALBUDDY_EVENT_PROPS = ["title", "datetime", "location", "url", "notes"];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function formatDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Retrieve today's events via EventKit (AppleScriptObjC)
async function getEventDictsFromEventKit(calendarNames: string[]): Promise<EventDict[]> {
  const scriptPath = path.join(environment.assetsPath, "get-calendar-events.applescript");
  const { stdout } = await execFileAsync("/usr/bin/osascript", [scriptPath, ...calendarNames], {
    // Leave room for the user to answer the calendar permission prompt
    timeout: 90_000,
    maxBuffer: 20 * 1024 * 1024,
  });
  const parsed: unknown = JSON.parse(stdout.trim() || "[]");
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && "error" in parsed) {
    throw new Error(String((parsed as { error: unknown }).error));
  }
  return Array.isArray(parsed) ? (parsed as EventDict[]) : [];
}

export function getIcalBuddyPath(): string | null {
  return ICALBUDDY_PATHS.find((binaryPath) => fs.existsSync(binaryPath)) ?? null;
}

interface DateInfo {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  isAllDay: boolean;
}

// Parse the date/time line of a single icalBuddy event
export function parseIcalBuddyDateInfo(rawEventStr: string, now: Date = new Date()): DateInfo | null {
  const indent = "\\s{4}";
  const date = "\\d{4}-\\d{2}-\\d{2}";
  const time = "\\d{2}:\\d{2}";
  const end = "(?:\\n|$)";

  const multiDay = rawEventStr.match(new RegExp(`\\n${indent}(${date}) at (${time}) - (${date}) at (${time})${end}`));
  if (multiDay) {
    return {
      startDate: multiDay[1],
      startTime: multiDay[2],
      endDate: multiDay[3],
      endTime: multiDay[4],
      isAllDay: false,
    };
  }
  const multiDayAllDay = rawEventStr.match(new RegExp(`\\n${indent}(${date}) - (${date})${end}`));
  if (multiDayAllDay) {
    return {
      startDate: multiDayAllDay[1],
      startTime: "00:00",
      endDate: multiDayAllDay[2],
      endTime: "23:59",
      isAllDay: true,
    };
  }
  const singleDayAllDay = rawEventStr.match(new RegExp(`\\n${indent}(${date})${end}`));
  if (singleDayAllDay) {
    return {
      startDate: singleDayAllDay[1],
      startTime: "00:00",
      endDate: singleDayAllDay[1],
      endTime: "23:59",
      isAllDay: true,
    };
  }
  const singleDay = rawEventStr.match(new RegExp(`\\n${indent}(${date}) at (${time}) - (${time})${end}`));
  if (singleDay) {
    return {
      startDate: singleDay[1],
      startTime: singleDay[2],
      endDate: singleDay[1],
      endTime: singleDay[3],
      isAllDay: false,
    };
  }
  const zeroDuration = rawEventStr.match(new RegExp(`\\n${indent}(${time})${end}`));
  if (zeroDuration) {
    const today = formatDate(now);
    return { startDate: today, startTime: zeroDuration[1], endDate: today, endTime: zeroDuration[1], isAllDay: false };
  }
  return null;
}

// Parse a single raw icalBuddy event into an EventDict
export function convertIcalBuddyEvent(rawEventStr: string, now: Date = new Date()): EventDict | null {
  const title = rawEventStr.match(/^(.*?)\r?\n/)?.[1] ?? "";
  const dateInfo = parseIcalBuddyDateInfo(rawEventStr, now);
  if (!title || !dateInfo) {
    return null;
  }
  return {
    title,
    startDate: `${dateInfo.startDate}T${dateInfo.startTime}`,
    endDate: `${dateInfo.endDate}T${dateInfo.endTime}`,
    isAllDay: dateInfo.isAllDay,
    location: rawEventStr.match(/\n\s{4}location: (.*?)(?:\r?\n|$)/)?.[1] ?? "",
    url: rawEventStr.match(/\n\s{4}url: (.*?)(?:\r?\n|$)/)?.[1] ?? "",
    notes: rawEventStr.match(/\n\s{4}notes: ([\s\S]*)$/)?.[1] ?? "",
  };
}

// Split raw icalBuddy output into EventDicts, dropping events with bad data
export function parseIcalBuddyOutput(output: string, now: Date = new Date()): EventDict[] {
  // The first element is always empty because the bullet is a prefix, not a
  // delimiter
  return output
    .split(/(?:^|\n)• /)
    .slice(1)
    .map((rawEventStr) => convertIcalBuddyEvent(rawEventStr, now))
    .filter((eventDict): eventDict is EventDict => eventDict !== null);
}

async function getEventDictsFromIcalBuddy(binaryPath: string, calendarNames: string[]): Promise<EventDict[]> {
  const props = ICALBUDDY_EVENT_PROPS.join(",");
  const args = [
    ...(calendarNames.length > 0 ? ["--includeCals", calendarNames.join(",")] : []),
    "--dateFormat",
    "%Y-%m-%d",
    "--noRelativeDates",
    "--timeFormat",
    "%H:%M",
    "--noCalendarNames",
    "--includeEventProps",
    props,
    "--propertyOrder",
    props,
    // Without '+0' the output omits the current date, which the parsing
    // relies on
    "eventsToday+0",
  ];
  const { stdout } = await execFileAsync(binaryPath, args, { timeout: 30_000, maxBuffer: 20 * 1024 * 1024 });
  return parseIcalBuddyOutput(stdout);
}

// Fetch the raw data for all of today's events from the preferred source
export async function getEventDicts(prefs: Prefs): Promise<EventDict[]> {
  const icalBuddyPath = prefs.useIcalBuddy ? getIcalBuddyPath() : null;
  if (icalBuddyPath) {
    return getEventDictsFromIcalBuddy(icalBuddyPath, prefs.calendarNames);
  }
  return getEventDictsFromEventKit(prefs.calendarNames);
}
