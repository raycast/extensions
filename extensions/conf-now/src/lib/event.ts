import type { Prefs } from "./prefs";

// Raw event data as produced by the calendar sources (AppleScript / icalBuddy)
export interface EventDict {
  title: string;
  // Local date/time without offset, e.g. "2026-12-18T09:00" or "2026-12-18T09:00:00"
  startDate: string;
  endDate: string;
  isAllDay?: boolean | string;
  location?: string;
  notes?: string;
  url?: string;
}

// A calendar event with all of its fields normalized
export interface CalendarEvent {
  id: string;
  title: string;
  start: Date;
  end: Date;
  isAllDay: boolean;
  // The URL to open (may use the zoommtg:// or msteams:// protocol)
  conferenceUrl: string | null;
  // The original https:// URL found in the event
  webUrl: string | null;
}

// Parse a local "YYYY-MM-DDTHH:mm[:ss]" string; strings without an offset are
// interpreted in the system's local timezone
export function parseLocalDateTime(raw: string): Date {
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!match) {
    return new Date(Number.NaN);
  }
  const [, year, month, day, hours, minutes, seconds] = match;
  return new Date(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes), Number(seconds ?? "0"));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");
}

// Return true if the given domain (e.g. "us02web.zoom.us") matches the given
// pattern (e.g. "*.zoom.us")
export function doesDomainMatchPattern(domain: string, pattern: string): boolean {
  const domainPatt = escapeRegExp(pattern.toLowerCase()).replace(/\\\*/g, "[a-z0-9-]+");
  return new RegExp(`^${domainPatt}$`).test(domain.toLowerCase());
}

const CLOSING_TO_OPENING: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

function countChar(value: string, char: string): number {
  return value.split(char).length - 1;
}

// Clean up the conference URL by removing extraneous trailing characters:
// sentence punctuation and closing brackets that have no opening match in the
// URL, e.g. "(https://zoom.us/j/123)" or "[link](https://zoom.us/j/123)."
export function normalizeUrl(url: string): string {
  let result = url;
  for (;;) {
    const last = result.slice(-1);
    const opening = CLOSING_TO_OPENING[last];
    const isUnmatchedClosing = !!opening && countChar(result, last) > countChar(result, opening);
    if (!".,;:!?".includes(last) && !isUnmatchedClosing) {
      return result;
    }
    result = result.slice(0, -1);
  }
}

// Compute a numeric score representing the likelihood that this is the
// conference URL we want; earlier domains in the preference list score higher
export function getUrlScore(url: string, conferenceDomains: string[]): number {
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    return -1;
  }
  const index = conferenceDomains.findIndex((pattern) => doesDomainMatchPattern(hostname, pattern));
  return index === -1 ? -1 : 10 * (conferenceDomains.length - index);
}

// Find the best conference URL among all URLs in the event's fields, whereby
// some services have higher precedence than others
export function parseConferenceUrl(eventDict: EventDict, conferenceDomains: string[]): string | null {
  const searchStr = Object.values(eventDict)
    .map((value) => String(value ?? ""))
    .join("\n");
  const urls = searchStr.match(/https:\/\/.*?(?=[\s><"']|$)/g);
  if (!urls) {
    return null;
  }
  let best: { url: string; score: number } | null = null;
  for (const rawUrl of urls) {
    const url = normalizeUrl(rawUrl);
    const score = getUrlScore(url, conferenceDomains);
    if (score >= 0 && (!best || score > best.score)) {
      best = { url, score };
    }
  }
  return best?.url ?? null;
}

function parseHttpsUrl(url: string): URL | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed : null;
  } catch {
    return null;
  }
}

// True if the hostname is the domain itself or one of its subdomains
function isHostOrSubdomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

export function isConvertibleZoomUrl(url: string): boolean {
  const parsed = parseHttpsUrl(url);
  return !!parsed && isHostOrSubdomain(parsed.hostname, "zoom.us") && parsed.pathname.startsWith("/j/");
}

export function isConvertibleMsteamsUrl(url: string): boolean {
  const parsed = parseHttpsUrl(url);
  return !!parsed && isHostOrSubdomain(parsed.hostname, "teams.microsoft.com") && parsed.pathname.startsWith("/l/");
}

// Convert an https: Zoom URL to the zoommtg: protocol so it opens directly in
// the Zoom app
export function convertZoomUrlToDirect(zoomUrl: string): string {
  const parsed = new URL(zoomUrl);
  const confno = parsed.pathname.replace(/^\/j\//, "").replace(/\/+$/, "");
  const params = new URLSearchParams({ action: "join", confno });
  parsed.searchParams.forEach((value, key) => params.append(key, value));
  return `zoommtg://${parsed.host}/join?${params}`;
}

// Convert an https: Microsoft Teams URL to the msteams: protocol so it opens
// directly in the Teams app
export function convertMsteamsUrlToDirect(msteamsUrl: string): string {
  return msteamsUrl.replace(/^https:\/\//, "msteams://");
}

export function isGoogleMeetUrl(url: string): boolean {
  const parsed = parseHttpsUrl(url);
  return !!parsed && parsed.hostname === "meet.google.com";
}

function parseBool(value: boolean | string | undefined): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "string" && value !== "") return ["1", "y", "yes", "true", "t"].includes(value.toLowerCase());
  return undefined;
}

export function createEvent(eventDict: EventDict, index: number, prefs: Prefs): CalendarEvent {
  const start = parseLocalDateTime(eventDict.startDate);
  const end = parseLocalDateTime(eventDict.endDate);
  const isAllDay = parseBool(eventDict.isAllDay) ?? (start.getHours() === 0 && start.getMinutes() === 0);

  const webUrl = parseConferenceUrl(eventDict, prefs.conferenceDomains);
  let conferenceUrl = webUrl;
  if (conferenceUrl && prefs.useDirectZoom && isConvertibleZoomUrl(conferenceUrl)) {
    conferenceUrl = convertZoomUrlToDirect(conferenceUrl);
  }
  if (conferenceUrl && prefs.useDirectMsteams && isConvertibleMsteamsUrl(conferenceUrl)) {
    conferenceUrl = convertMsteamsUrlToDirect(conferenceUrl);
  }

  return {
    id: `${index}-${eventDict.startDate}-${eventDict.title}`,
    title: eventDict.title,
    start,
    end,
    isAllDay,
    conferenceUrl,
    webUrl,
  };
}
