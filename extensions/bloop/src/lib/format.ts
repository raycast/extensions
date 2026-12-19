import type { Email } from "./types";

/** "Ada Lovelace <ada@example.com>" → its name and address. A bare address is its own name. */
export function parseAddress(text: string): { name: string; address: string } {
  const match = text.match(/^\s*"?(.*?)"?\s*<([^>]+)>\s*$/);
  if (!match) return { name: text.trim(), address: text.trim() };
  return { name: match[1].trim() || match[2], address: match[2].trim() };
}

/** A date as Bloop reads one: local time, to the minute, no milliseconds. */
export function stamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** Whole days from `date` to today: 1 for yesterday, -1 for tomorrow. Rounded, as a day around a clock change isn't 24 hours. */
const daysAgo = (date: Date) =>
  Math.round((startOfDay(new Date()).getTime() - startOfDay(date).getTime()) / 86_400_000);

const time = (date: Date) => date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** "14:03" today, "Mon" this week, "5 Nov" this year, "5 Nov 2024" before. Ahead: "Tomorrow 09:00", "Fri 09:00", "5 Jan". */
export function shortWhen(iso: string): string {
  const date = new Date(iso);
  const days = daysAgo(date);
  if (days === 0) return time(date);
  if (days === -1) return `Tomorrow ${time(date)}`;
  if (days < 0 && days > -7) return `${date.toLocaleDateString(undefined, { weekday: "short" })} ${time(date)}`;
  if (days > 0 && days < 7) return date.toLocaleDateString(undefined, { weekday: "short" });
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: sameYear ? undefined : "numeric" });
}

export function longWhen(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });
}

/** Emails grouped Today, Yesterday, This Week, Earlier, keeping their order. Empty groups are left out. */
export function byDay(emails: Email[]): { title: string; emails: Email[] }[] {
  const titles = ["Today", "Yesterday", "This Week", "Earlier"];
  const groups = titles.map((title) => ({ title, emails: [] as Email[] }));
  for (const email of emails) {
    const days = daysAgo(new Date(email.date));
    groups[days < 1 ? 0 : days < 2 ? 1 : days < 7 ? 2 : 3].emails.push(email);
  }
  return groups.filter((group) => group.emails.length > 0);
}

/** A subject or a name inside Markdown, as written: its *, _, [, < and the like don't restyle it or make links. */
export function inline(text: string): string {
  return text.replace(/[\\`*_[\]<>!|#~]/g, "\\$&");
}

/**
 * Email text in Markdown, shown as written: nothing in it restyles it, links it or loads a remote image
 * (which could tell a sender you read it), and its line breaks stay where they were.
 */
export function asText(text: string): string {
  return inline(text)
    .replace(/^(\s*)([+-]|\d+\.)(\s)/gm, "$1\\$2$3")
    .replace(/^(\s*)(=+|-+)\s*$/gm, "$1\\$2")
    .replace(/([^\n])\n(?!\n)/g, "$1  \n");
}

/** "Re: Notes", without stacking another "Re:". */
export function prefixed(prefix: "Re" | "Fwd", subject: string): string {
  const pattern = prefix === "Re" ? /^re:/i : /^(fwd?|fw):/i;
  return pattern.test(subject.trim()) ? subject : `${prefix}: ${subject}`;
}

/** The times Snooze offers, in the person's own time zone. */
export function snoozeTimes(now = new Date()): { title: string; date: Date }[] {
  const at = (days: number, hour: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour);
  // At least three hours away, on the hour.
  const laterToday = new Date(now.getTime() + 3 * 3_600_000);
  if (laterToday.getMinutes() > 0) laterToday.setHours(laterToday.getHours() + 1);
  laterToday.setMinutes(0, 0, 0);
  const saturday = (6 - now.getDay() + 7) % 7 || 7;
  const monday = (1 - now.getDay() + 7) % 7 || 7;
  // On a weekend, the coming Saturday is a week away.
  const weekend = now.getDay() === 0 || now.getDay() === 6;
  const times = [
    { title: "Tomorrow", date: at(1, 9) },
    { title: weekend ? "Next Weekend" : "This Weekend", date: at(saturday, 9) },
    { title: "Next Week", date: at(monday, 9) },
  ];
  // Later today only while there's still a later today.
  if (laterToday.getDate() === now.getDate() && laterToday.getHours() <= 21) {
    times.unshift({ title: "Later Today", date: laterToday });
  }
  return times;
}
