import { fetchAllPages } from "../api";
import { endpoints } from "../constants";
import { OnCallScheduleItem, OnCallShift } from "../interface";
import { getCurrentShift, getScheduleName, getUpcomingShifts, getUserName, sortSchedules } from "../widget-data";

type Input = {
  /**
   * How many days of upcoming shifts to include, from 1 to 31. Defaults to 7.
   * Use a larger number for questions about later dates, like "who's on call next week?".
   */
  days?: number;
};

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
 * Get who is on call right now and the upcoming shifts for every on-call schedule.
 */
export default async function (input: Input) {
  const days = Math.min(31, Math.max(1, Math.round(Number(input?.days) || 7)));
  const now = new Date();
  const to = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  const range = `from=${encodeURIComponent(now.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;

  const schedules = sortSchedules(await fetchAllPages<OnCallScheduleItem>(`${endpoints.onCallSchedules}?${range}`));

  return {
    current_time: now.toISOString(),
    schedules: schedules.map((schedule) => {
      const current = getCurrentShift(schedule, now.getTime());

      return {
        id: schedule.id,
        name: getScheduleName(schedule),
        is_default_schedule: schedule.attributes.default_schedule,
        team_name: schedule.attributes.team_name,
        // `null` means nobody is on call for this schedule right now
        on_call_now: current ? describeShift(current) : null,
        upcoming_shifts: getUpcomingShifts(schedule, now.getTime()).map(describeShift),
      };
    }),
  };
}
