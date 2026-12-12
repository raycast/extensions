import { IncidentItem, IncidentTimelineItem } from "./interface";

// An incident can be reopened for 24 hours after it was resolved
const REOPEN_WINDOW = 24 * 60 * 60 * 1000;
// The newest events are the ones worth reading in a side panel
const TIMELINE_LIMIT = 30;
const TIMELINE_TEXT_LIMIT = 280;

export type IncidentFilter = "all" | "ongoing" | "acknowledged" | "resolved";
export type IncidentAction = "acknowledge" | "resolve" | "reopen";

// Incidents that weren't raised by a monitor can have no name
export function getIncidentName(incident: IncidentItem) {
  return incident.attributes.name || incident.attributes.cause || `Incident ${incident.id}`;
}

export function isResolved(incident: IncidentItem) {
  return incident.attributes.status === "Resolved" || !!incident.attributes.resolved_at;
}

export function isAcknowledged(incident: IncidentItem) {
  return incident.attributes.status === "Acknowledged";
}

export function canReopen(incident: IncidentItem, now: number) {
  const resolvedAt = incident.attributes.resolved_at ? new Date(incident.attributes.resolved_at).getTime() : NaN;
  return isResolved(incident) && now - resolvedAt < REOPEN_WINDOW;
}

export function matchesFilter(incident: IncidentItem, filter: IncidentFilter) {
  if (filter === "all") return true;
  if (filter === "resolved") return isResolved(incident);
  if (isResolved(incident)) return false;

  return filter === "acknowledged" ? isAcknowledged(incident) : !isAcknowledged(incident);
}

const timelineTitles: Record<string, string> = {
  comment: "Comment",
  payload: "Payload received",
  response_item: "Response",
  ai_sre: "AI SRE",
  status_report_card: "Status report",
};

function shorten(text: string) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > TIMELINE_TEXT_LIMIT ? `${flat.slice(0, TIMELINE_TEXT_LIMIT).trimEnd()}…` : flat;
}

// A comment's content is an object with its text and author, and other items have plain text or nothing readable
function describeTimelineItem(item: IncidentTimelineItem) {
  const { item_type: type, data } = item.attributes;
  const content = data?.content;
  const text = typeof content === "string" ? content : typeof content?.text === "string" ? content.text : "";
  const author = typeof content === "object" && content?.user?.name ? content.user.name : undefined;
  const title = data?.title?.trim() || (author && type === "comment" ? `${author} commented` : timelineTitles[type]);

  return { title: title || (text ? "" : "Update"), text: shorten(text) };
}

// The incident's timeline as Markdown, oldest first, for the detail panel
export function formatTimeline(items: IncidentTimelineItem[], formatTime: (date: string) => string) {
  const sorted = [...items]
    .filter((item) => item.attributes.item_type !== "timeline_truncated")
    .sort((a, b) => new Date(a.attributes.at).getTime() - new Date(b.attributes.at).getTime());
  const isTruncated = sorted.length > TIMELINE_LIMIT || sorted.length < items.length;

  if (sorted.length === 0) return "Nothing on the timeline yet.";

  const lines = sorted.slice(-TIMELINE_LIMIT).map((item) => {
    const { title, text } = describeTimelineItem(item);
    const heading = [`\`${formatTime(item.attributes.at)}\``, title && `**${title}**`].filter(Boolean).join(" ");

    return text ? `${heading}\n\n> ${text}` : heading;
  });

  return [...(isTruncated ? ["_Earlier events are in Better Stack._"] : []), ...lines].join("\n\n");
}
