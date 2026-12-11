import { HeartbeatItem, MonitorItem, OnCallScheduleItem, OnCallShift, OnCallUser } from "./interface";

function count(amount: number, noun: string) {
  return `${amount} ${noun}${amount === 1 ? "" : "s"}`;
}

function getMonitorTitle(monitor: MonitorItem) {
  return monitor.attributes.pronounceable_name || monitor.attributes.url || `Monitor ${monitor.id}`;
}

// The headline and the line under it for the Status widget
export function getStatusSummary(monitors: MonitorItem[], heartbeats: HeartbeatItem[]) {
  const downMonitors = monitors.filter((monitor) => monitor.attributes.status === "down");
  const downHeartbeats = heartbeats.filter((heartbeat) => heartbeat.attributes.status === "down");
  const downNames = [
    ...downMonitors.map(getMonitorTitle),
    ...downHeartbeats.map((heartbeat) => heartbeat.attributes.name),
  ];

  if (monitors.length === 0 && heartbeats.length === 0) {
    return {
      isDown: false,
      title: "Nothing to Monitor Yet",
      subtitle: "Add a monitor or a heartbeat to see its status",
    };
  }

  if (downNames.length > 0) {
    const parts = [
      downMonitors.length > 0 && count(downMonitors.length, "monitor"),
      downHeartbeats.length > 0 && count(downHeartbeats.length, "heartbeat"),
    ].filter(Boolean);
    const shown = downNames.slice(0, 3).join(", ");
    const more = downNames.length > 3 ? ` and ${downNames.length - 3} more` : "";

    return { isDown: true, title: `${parts.join(" and ")} down`, subtitle: `${shown}${more}` };
  }

  const validating = monitors.filter((monitor) => monitor.attributes.status === "validating").length;
  const paused =
    monitors.filter((monitor) => monitor.attributes.status === "paused").length +
    heartbeats.filter((heartbeat) => heartbeat.attributes.status === "paused").length;
  const details = [
    monitors.length > 0 && count(monitors.length, "monitor"),
    heartbeats.length > 0 && count(heartbeats.length, "heartbeat"),
    paused > 0 && `${paused} paused`,
  ].filter(Boolean);

  return {
    isDown: false,
    title: validating > 0 ? `Checking ${count(validating, "monitor")}` : "All systems operational",
    subtitle: details.join(" · "),
  };
}

// The monitors the Response Time widget charts: the ones named in its preference, or else the first few that are being checked
export function pickMonitors(monitors: MonitorItem[], preference: string | undefined, limit: number) {
  const wanted = (preference ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  if (wanted.length > 0) {
    return wanted
      .map((value) =>
        monitors.find(
          (monitor) =>
            monitor.id === value ||
            monitor.attributes.pronounceable_name?.toLowerCase() === value ||
            monitor.attributes.url?.toLowerCase() === value,
        ),
      )
      .filter((monitor): monitor is MonitorItem => !!monitor)
      .filter((monitor, index, all) => all.indexOf(monitor) === index)
      .slice(0, limit);
  }

  const rank = (monitor: MonitorItem) => (monitor.attributes.status === "down" ? 0 : 1);

  return monitors
    .filter((monitor) => ["up", "down", "validating"].includes(monitor.attributes.status))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, limit);
}

export interface ChartPoint {
  time: number;
  value: number | null;
}

// Averages samples into evenly sized buckets of time, so a day of checks fits in a small chart. Buckets without samples stay empty.
export function bucketSamples(samples: { at: string; value: number }[], start: number, end: number, buckets: number) {
  const size = (end - start) / buckets;
  const sums = new Array<number>(buckets).fill(0);
  const counts = new Array<number>(buckets).fill(0);

  for (const sample of samples) {
    const time = new Date(sample.at).getTime();
    if (!Number.isFinite(time) || !Number.isFinite(sample.value) || time < start || time > end) continue;

    const index = Math.min(buckets - 1, Math.floor((time - start) / size));
    sums[index] += sample.value;
    counts[index] += 1;
  }

  return sums.map<ChartPoint>((sum, index) => ({
    time: Math.round(start + size * (index + 0.5)),
    value: counts[index] > 0 ? sum / counts[index] : null,
  }));
}

// 0.2 → "200 ms", 1.5 → "1.5 s". Better Stack reports response times in seconds.
export function formatResponseTime(seconds: number) {
  const milliseconds = Math.round(seconds * 1000);
  if (milliseconds < 1000) return `${milliseconds} ms`;
  return `${(milliseconds / 1000).toFixed(milliseconds < 10000 ? 1 : 0)} s`;
}

export function getUserName(user: OnCallUser) {
  return [user.first_name, user.last_name].filter(Boolean).join(" ") || user.email;
}

// Says who's away, so it's clear who can be reached: "Ada Lovelace (on holiday)"
export function getUserLabel(user: OnCallUser) {
  return user.on_holiday ? `${getUserName(user)} (on holiday)` : getUserName(user);
}

export function getScheduleName(schedule: OnCallScheduleItem) {
  return schedule.attributes.name || (schedule.attributes.default_schedule ? "Primary Schedule" : "On-Call Schedule");
}

// The team's default schedule comes first, then the others by name
export function sortSchedules(schedules: OnCallScheduleItem[]) {
  return [...schedules].sort(
    (a, b) =>
      Number(b.attributes.default_schedule) - Number(a.attributes.default_schedule) ||
      getScheduleName(a).localeCompare(getScheduleName(b)),
  );
}

export function getCurrentShift(schedule: OnCallScheduleItem, now: number): OnCallShift | undefined {
  return (schedule.attributes.shifts ?? []).find(
    (shift) => new Date(shift.starts_at).getTime() <= now && new Date(shift.ends_at).getTime() > now,
  );
}

export function getUpcomingShifts(schedule: OnCallScheduleItem, now: number) {
  return (schedule.attributes.shifts ?? [])
    .filter((shift) => new Date(shift.starts_at).getTime() > now)
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
}

// "17:00" for later today, "Fri 09:00" within a week, "Dec 24, 09:00" after that
export function formatShiftTime(dateString: string, now: number) {
  const date = new Date(dateString);
  const time = date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const days = (date.getTime() - now) / 86400000;

  if (date.toDateString() === new Date(now).toDateString()) return time;
  if (days > 0 && days < 7) return `${date.toLocaleDateString(undefined, { weekday: "short" })} ${time}`;
  return `${date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${time}`;
}

export interface OnCallRow {
  id: string;
  schedule: OnCallScheduleItem;
  // Missing when nobody is on call for the schedule right now
  shift?: OnCallShift;
  isCurrent: boolean;
  // "next" is the shift that follows the current one on its schedule, and "later" is everything after that
  state: "current" | "next" | "later";
}

// The rows of the On Call Now widget, like a calendar: who's on call now for each schedule, then the shifts coming up, soonest first
function getScheduleRows(schedules: OnCallScheduleItem[], now: number) {
  const current = schedules.map<OnCallRow>((schedule) => ({
    id: `${schedule.id}-now`,
    schedule,
    shift: getCurrentShift(schedule, now),
    isCurrent: true,
    state: "current",
  }));
  const upcoming = schedules
    .flatMap((schedule) =>
      getUpcomingShifts(schedule, now).map<OnCallRow>((shift, index) => ({
        id: `${schedule.id}-${shift.starts_at}`,
        schedule,
        shift,
        isCurrent: false,
        state: index === 0 ? "next" : "later",
      })),
    )
    .sort((a, b) => new Date(a.shift?.starts_at ?? 0).getTime() - new Date(b.shift?.starts_at ?? 0).getTime());

  return [...current, ...upcoming];
}

// Rows are grouped by team, so that the shifts of different teams aren't interleaved. Within a team it's who is on
// call now, then the upcoming shifts, soonest first, up to `perTeam` rows. The overall limit is shared out evenly,
// so one team can't push the others off the card.
export function getOnCallRows(schedules: OnCallScheduleItem[], now: number, limit: number, perTeam = Infinity) {
  const teams = new Map<string, OnCallScheduleItem[]>();
  for (const schedule of schedules) {
    const key = schedule.attributes.team_id ?? schedule.attributes.team_name ?? "";
    teams.set(key, [...(teams.get(key) ?? []), schedule]);
  }

  const groups = [...teams.values()]
    .sort((a, b) => (a[0].attributes.team_name ?? "").localeCompare(b[0].attributes.team_name ?? ""))
    .map((teamSchedules) => getScheduleRows(teamSchedules, now).slice(0, Math.max(0, perTeam)));

  // Hand out the rows one team at a time until the card is full
  const counts = groups.map(() => 0);
  let remaining = Math.max(0, limit);
  while (remaining > 0 && groups.some((rows, index) => counts[index] < rows.length)) {
    for (let index = 0; index < groups.length && remaining > 0; index++) {
      if (counts[index] < groups[index].length) {
        counts[index]++;
        remaining--;
      }
    }
  }

  return groups.flatMap((rows, index) => rows.slice(0, counts[index]));
}

// What the calendar icon at the end of a row says when it's hovered
export function describeOnCallRow(row: OnCallRow, now: number) {
  if (!row.shift) return "Nobody is on call right now";

  const range = row.isCurrent
    ? `Until ${formatShiftTime(row.shift.ends_at, now)}`
    : `From ${formatShiftTime(row.shift.starts_at, now)} until ${formatShiftTime(row.shift.ends_at, now)}`;

  return row.shift.override ? `${range}, covering instead of the rotation` : range;
}

// Tokens that can reach several teams get every team's schedules, so rows need to say whose they are
export function hasSeveralTeams(schedules: OnCallScheduleItem[]) {
  return new Set(schedules.map((schedule) => schedule.attributes.team_id ?? schedule.attributes.team_name)).size > 1;
}

// A shorthand label for when the next person takes over: "5pm" later today, "Mon 8am" within a week, "Dec 24" after that
export function formatHandover(dateString: string, now: number) {
  const date = new Date(dateString);
  const days = (date.getTime() - now) / 86400000;

  if (days >= 7) return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

  const hours = date.getHours();
  const minutes = date.getMinutes();
  const time = `${hours % 12 || 12}${minutes > 0 ? `:${String(minutes).padStart(2, "0")}` : ""}${hours < 12 ? "am" : "pm"}`;

  if (date.toDateString() === new Date(now).toDateString()) return time;
  return `${date.toLocaleDateString("en-US", { weekday: "short" })} ${time}`;
}
