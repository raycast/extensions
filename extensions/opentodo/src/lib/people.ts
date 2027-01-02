import type { Circle, Person } from "../api/people";
import { isCalendarDay } from "../api/compatibility";
import { addDaysYmd, daysBetween, getLocalToday } from "./dates";
import { safeText } from "./e2ee";

export type PeopleFilter = "all" | "touch" | "due" | "birthdays" | "snoozed";

export function localTime(person: Person, now: Date) {
  if (!person.timezone) return;
  try {
    const zone = person.timezone;
    const time = now.toLocaleTimeString(undefined, {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
    });
    return `${time} · ${zone.split("/").pop()?.replaceAll("_", " ")}`;
  } catch {
    // Invalid, unsupported or encrypted zone. Never substitute our own time.
    return;
  }
}

function nextBirthday(person: Person, today: string) {
  if (!Array.isArray(person.dates)) return;
  const birthday = person.dates.find((d) => d.kind === "birthday");
  if (!birthday || !isCalendarDay(birthday.date.replace(/^--/, "2000-")))
    return;
  const monthDay = birthday.date.slice(-5);
  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1]) {
    if (Number(birthday.date.slice(0, 4)) > y) continue;
    const day = `${y}-${monthDay}`;
    // OpenTodo observes leap-day birthdays on Feb 28 in common years.
    const on =
      monthDay === "02-29" && new Date(day).getUTCDate() !== 29
        ? `${y}-02-28`
        : day;
    const days = daysBetween(today, on);
    if (days != null && days >= 0 && days <= 30) return on;
  }
}

export function contactStatus(
  person: Person,
  circles: Circle[],
  today: string,
) {
  const members = circles.filter(
    (c) => !c.deleted_at && !c.rule && person.circle_ids?.includes(c.id),
  );
  const rhythms = members.flatMap((c) =>
    c.every && c.every > 0 ? [c.every] : [],
  );
  // Zero is a deliberate opt-out. Only absent/null inherits from circles.
  const every = person.every ?? (rhythms.length ? Math.min(...rhythms) : 0);
  const since = person.heard_on || getLocalToday(new Date(person.created_at));
  const quiet =
    person.quiet_until && person.quiet_until > today
      ? person.quiet_until
      : undefined;
  const due = every && !quiet ? addDaysYmd(since, every) : undefined;
  const overdue = due && due <= today ? daysBetween(due, today) : null;
  return {
    person,
    every,
    quiet,
    overdue,
    birthday: quiet ? undefined : nextBirthday(person, today),
    circles: members.map((c) => safeText(c.name)),
  };
}

export type Contact = ReturnType<typeof contactStatus>;

export function isActiveContact(p: Person) {
  return !p.deleted_at && !p.died_on && !p.archived;
}

export function peopleForFilter(
  people: Person[],
  circles: Circle[],
  today: string,
  filter: PeopleFilter,
) {
  const contacts = people
    .filter(isActiveContact)
    .map((p) => contactStatus(p, circles, today));
  return contacts
    .filter((c) => {
      switch (filter) {
        case "all":
          return true;
        case "touch":
          return c.overdue !== null || c.birthday;
        case "due":
          return c.overdue !== null;
        case "birthdays":
          return c.birthday;
        case "snoozed":
          return c.quiet;
      }
    })
    .sort((a, b) => {
      if (filter === "all") {
        const byPin = Number(!!b.person.pinned) - Number(!!a.person.pinned);
        if (byPin) return byPin;
      } else if (filter === "snoozed") {
        const byEnd = (a.quiet ?? "").localeCompare(b.quiet ?? "");
        if (byEnd) return byEnd;
      } else {
        if (filter !== "due") {
          const byDay = (a.birthday ?? "9999").localeCompare(
            b.birthday ?? "9999",
          );
          if (byDay) return byDay;
        }
        const byRhythm =
          (b.overdue ?? 0) / (b.every || 1) - (a.overdue ?? 0) / (a.every || 1);
        if (byRhythm) return byRhythm;
      }
      return (
        safeText(a.person.name).localeCompare(safeText(b.person.name)) ||
        a.person.id.localeCompare(b.person.id)
      );
    });
}
