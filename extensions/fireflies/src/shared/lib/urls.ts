const MEETING_HOST_PATTERNS = [
  /(?:^|\.)zoom\.us$/i,
  /^meet\.google\.com$/i,
  /^teams\.microsoft\.com$/i,
  /^teams\.live\.com$/i,
  /(?:^|\.)webex\.com$/i,
  /^app\.chime\.aws$/i,
  /(?:^|\.)whereby\.com$/i,
];

export function buildMeetingWebUrl(meetingId: string, webAppUrl = "https://app.fireflies.ai"): string {
  return `${webAppUrl.replace(/\/+$/, "")}/view/${encodeURIComponent(meetingId)}`;
}

export function buildMeetingPrepWebUrl(meetingId: string, webAppUrl = "https://app.fireflies.ai"): string {
  const url = new URL("/welcome/meeting-prep", webAppUrl);
  url.searchParams.set("pid", meetingId);
  return url.toString();
}

export function buildMeetingPrepDesktopUrl(meetingId: string, scheme = "fireflies"): string {
  return `${scheme}://meeting-prep?meetingId=${encodeURIComponent(meetingId)}`;
}

export function buildLiveMeetingDesktopUrl(meetingId: string, scheme = "fireflies"): string {
  return `${scheme}://live/${encodeURIComponent(meetingId)}`;
}

export function buildLiveMeetingWebUrl(meetingId: string, webAppUrl = "https://app.fireflies.ai"): string {
  return `${webAppUrl.replace(/\/+$/, "")}/live/${encodeURIComponent(meetingId)}`;
}

export function isValidMeetingUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function extractMeetingUrlFromText(text: string): string | null {
  const urlMatches = text.match(/https:\/\/[^\s<>")]+/gi);
  if (!urlMatches) return null;

  for (const candidate of urlMatches) {
    try {
      const parsed = new URL(candidate);
      if (MEETING_HOST_PATTERNS.some((pattern) => pattern.test(parsed.hostname))) {
        return parsed.toString();
      }
    } catch {
      continue;
    }
  }
  return null;
}
