import { Icon, Image, open } from "@raycast/api";
import { getFavicon } from "@raycast/utils";
import { isPersonalEmailDomain } from "./emailDomainUtils";
import { emailDomain, PersonRef } from "./meetings";

// Formatting and links shared by the widgets and the Meeting Prep command.

export const openNote = (id: string) => open(`granola://open-document?document_id=${encodeURIComponent(id)}`);
export const startNote = () => open("granola://new-document?creation_source=raycast");

// --- Formatting --------------------------------------------------------------------------------

const DAY = 24 * 60 * 60_000;

function startOfDay(time: number) {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function formatTime(time: number) {
  return new Date(time).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** "Today", "Tomorrow", "Yesterday", a weekday within the coming week, or a date. */
export function formatDay(time: number, now = Date.now()) {
  const days = Math.round((startOfDay(time) - startOfDay(now)) / DAY);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days > 1 && days < 7) return new Date(time).toLocaleDateString(undefined, { weekday: "long" });
  return new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** A day to follow "since" mid-sentence: "yesterday", "Monday", "Oct 12". */
export function formatSince(time: number, now = Date.now()) {
  const day = formatDay(time, now);
  return ["Today", "Yesterday", "Tomorrow"].includes(day) ? day.toLowerCase() : day;
}

/** A start time with its day, leaving the day out when it's today: "2:00 PM", "Tomorrow 9:00 AM". */
export function formatWhen(time: number, now = Date.now()) {
  const day = formatDay(time, now);
  return day === "Today" ? formatTime(time) : `${day} ${formatTime(time)}`;
}

/** How long ago, in short form: "Today", "3d ago", "5w ago", "4mo ago". */
export function formatAgo(time: number, now = Date.now()) {
  // Rounded, as a day changing to or from daylight saving time is 23 or 25 hours long.
  const days = Math.round((startOfDay(now) - startOfDay(time)) / DAY);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 14) return `${days}d ago`;
  if (days < 60) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

/**
 * What to say about someone with no earlier note. It's only their first meeting if every note was
 * loaded; otherwise `since` is how far back the loaded notes reach, and they may be older contacts.
 */
export function noHistoryLabel(since: number | undefined): { text: string; tooltip: string; isFirst: boolean } {
  if (since === undefined) return { text: "First meeting", tooltip: "No notes with them yet", isFirst: true };
  return {
    text: `No notes since ${formatSince(since)}`,
    tooltip: `No notes with them since ${formatSince(since)}, as far back as your notes loaded`,
    isFirst: false,
  };
}

/** "Dana, Lee +2". */
export function attendeeSummary(people: PersonRef[], shown = 2) {
  const names = people.slice(0, shown).map((person) => person.name.split(" ")[0]);
  const more = people.length - shown;
  return more > 0 ? `${names.join(", ")} +${more}` : names.join(", ");
}

/** A person's photo, their company's icon for work addresses, or a generic person icon. */
export function personIcon(person: Pick<PersonRef, "avatar" | "email">): Image.ImageLike {
  if (person.avatar?.startsWith("https://")) {
    return { source: person.avatar, mask: Image.Mask.Circle, fallback: Icon.PersonCircle };
  }
  const domain = emailDomain(person.email);
  if (domain && !isPersonalEmailDomain(domain)) return getFavicon(`https://${domain}`, { fallback: Icon.PersonCircle });
  return Icon.PersonCircle;
}

export function linkedInUrl(handle: string) {
  if (/^https?:\/\//i.test(handle)) return handle;
  return `https://www.linkedin.com/in/${handle.replace(/^\/?(in\/)?/, "")}`;
}
