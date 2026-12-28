import type { TimelineEvent } from "./events";

const eventIds = ({ id, aliases = [] }: TimelineEvent) => [id, ...aliases];

/** Under one of the event's IDs, its own or a nearby one, unless the group names a similar event. */
function belongsTo(group: string[], event: TimelineEvent): boolean {
  const holds = (ids: string[] = []) => ids.some((id) => group.includes(id));
  return !holds(event.otherIds) && (holds(eventIds(event)) || holds(event.nearbyIds));
}

/**
 * A bookmark is a group of all IDs its event had when it was set, so that it is found under any of them.
 * Older versions stored a plain list of IDs.
 */
export function parseBookmarks(stored: string | undefined): string[][] {
  return (JSON.parse(stored ?? "[]") as (string | string[])[]).map((group) => [group].flat());
}

export function toggle(groups: string[][], event: TimelineEvent): string[][] {
  const others = groups.filter((group) => !belongsTo(group, event));
  return others.length < groups.length ? others : [...groups, eventIds(event)];
}

export function isBookmarked(event: TimelineEvent, bookmarks: string[][]): boolean {
  return bookmarks.some((group) => belongsTo(group, event));
}
