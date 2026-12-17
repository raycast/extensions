import { fetchAllPages } from "../api";
import { endpoints } from "../constants";
import { OnCallScheduleItem, OnCallShift } from "../interface";
import { getCurrentShift, getScheduleName, getUserName, sortSchedules } from "../widget-data";

type Input = {
  /**
   * LEAVE THIS EMPTY unless the user asks about a specific date or period. Questions like "who's on call?",
   * "who's on call now?" or "who's next?" need no dates: the tool starts from the current time by itself.
   * Never guess today's date for this.
   *
   * For a specific date or period, the start of it, as a date like "2026-12-24" or an ISO 8601 timestamp.
   * Past dates work, for questions like "who was on call last weekend?".
   * A date without a time means the start of that day in the user's time zone.
   */
  from?: string;
  /**
   * Only with `from`: the end of the period, in the same forms. At most 31 days after `from`.
   * A date without a time includes that whole day. Defaults to `days` after `from`.
   */
  to?: string;
  /**
   * How many days to look at, from 1 to 31, counted from now or from `from`. Defaults to 7.
   * Use a larger number, without any dates, for questions like "who's on call over the next two weeks?".
   */
  days?: number;
};

const DAY = 24 * 60 * 60 * 1000;
// The API accepts a range of up to 31 days
const MAX_DAYS = 31;

// Reads "2026-12-24" as a day in the user's time zone, and anything else as a timestamp
export function parseDate(value: string, endOfDay = false) {
  const dateOnly = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);

  const invalid = new Error(`"${value}" isn't a date. Use a date like 2026-12-24 or an ISO 8601 timestamp.`);

  if (dateOnly) {
    const [, year, month, day] = dateOnly.map(Number);
    const date = new Date(year, month - 1, day);

    // The Date constructor turns February 30 into March 2, so check that the day exists
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) throw invalid;

    return endOfDay ? new Date(year, month - 1, day + 1) : date;
  }

  const date = new Date(value.trim());
  if (Number.isNaN(date.getTime())) throw invalid;

  return date;
}

export function getRange(input: Input | undefined, now: Date) {
  const from = input?.from?.trim() ? parseDate(input.from) : now;
  const days = Math.min(MAX_DAYS, Math.max(1, Math.round(Number(input?.days) || 7)));
  let to = input?.to?.trim() ? parseDate(input.to, true) : new Date(from.getTime() + days * DAY);

  // An end before the start is treated as a single day, and a range that's too long is cut to what the API accepts
  if (to.getTime() <= from.getTime()) to = new Date(from.getTime() + DAY);
  if (to.getTime() - from.getTime() > MAX_DAYS * DAY) to = new Date(from.getTime() + MAX_DAYS * DAY);

  return { from, to };
}

// Phone numbers are left out, since they aren't needed to answer who's on call
function describeShift(shift: OnCallShift) {
  return {
    starts_at: shift.starts_at,
    ends_at: shift.ends_at,
    is_override: shift.override,
    people: shift.users.map((user) => ({
      name: getUserName(user),
      email: user.email,
      on_holiday: !!user.on_holiday,
    })),
  };
}

/**
 * Get who is on call for every on-call schedule: right now, next, or over any range of up to 31 days, past or future.
 */
export default async function (input: Input) {
  const now = new Date();
  const { from, to } = getRange(input, now);
  const includesNow = from.getTime() <= now.getTime() && to.getTime() > now.getTime();
  const range = `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;

  const schedules = sortSchedules(await fetchAllPages<OnCallScheduleItem>(`${endpoints.onCallSchedules}?${range}`));

  return {
    current_time: now.toISOString(),
    // Times below are in UTC. This is the user's time zone, to convert them for the answer.
    user_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    range: { from: from.toISOString(), to: to.toISOString() },
    schedules: schedules.map((schedule) => {
      const current = includesNow ? getCurrentShift(schedule, now.getTime()) : undefined;

      return {
        id: schedule.id,
        name: getScheduleName(schedule),
        is_default_schedule: schedule.attributes.default_schedule,
        team_name: schedule.attributes.team_name,
        // Only present when the range includes the current time. `null` means nobody is on call right now.
        ...(includesNow ? { on_call_now: current ? describeShift(current) : null } : {}),
        // Every shift that overlaps the range, earliest first
        shifts: [...(schedule.attributes.shifts ?? [])]
          .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())
          .map(describeShift),
      };
    }),
  };
}
