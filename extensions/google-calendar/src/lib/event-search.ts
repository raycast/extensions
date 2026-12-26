import type { calendar_v3 } from "@googleapis/calendar";

export function eventSearchKeywords(event: calendar_v3.Schema$Event): string[] {
  const keywords = new Set<string>();
  for (const { displayName, email } of event.attendees ?? []) {
    if (displayName) keywords.add(displayName);
    if (email) {
      keywords.add(email);
      const domain = email.split("@")[1];
      if (domain) keywords.add(domain);
    }
  }

  // Calendar descriptions can contain HTML. Search the visible words, not link attributes.
  const description = event.description
    ?.replace(/<\/?[a-z][^>]*>/gi, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
  if (description) keywords.add(description);
  return [...keywords];
}
