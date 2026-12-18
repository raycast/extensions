import { parseAlarmInput, type ParsedAlarm } from "./parser";
import { formatRecurrenceShort } from "./recurrence";
import { DEFAULT_SETTINGS, type Alarm, type AlarmSettings } from "./types";
const pad = (n: number) => String(n).padStart(2, "0");
export const formatTime24 = (d: Date | Pick<Alarm, "hour" | "minute">) =>
  d instanceof Date
    ? pad(d.getHours()) + ":" + pad(d.getMinutes())
    : pad(d.hour) + ":" + pad(d.minute);
export const alarmTime = (a: Alarm) =>
  formatTime24(a.nextTriggerAt ? new Date(a.nextTriggerAt) : a);
export function formatCountdown(date: Date, now = new Date()) {
  const ms = +date - +now;
  if (ms <= 0) return "Due";
  if (ms < 60000) return "in <1m";
  const m = Math.ceil(ms / 60000);
  return (
    "in " +
    [m >= 60 ? Math.floor(m / 60) + "h" : "", m % 60 ? (m % 60) + "m" : ""]
      .filter(Boolean)
      .join(" ")
  );
}
export function formatMenuBarTitle(
  a: Alarm | undefined,
  mode: AlarmSettings["menuBarDisplayMode"],
  now = new Date(),
  ringingCount = 1,
) {
  if (!a) return;
  if (a.status === "ringing")
    return ringingCount > 1
      ? ringingCount + " alarms"
      : truncate(a.title || "Alarm", 12);
  if (mode === "icon-only") return;
  const ms = Date.parse(a.nextTriggerAt!) - +now;
  return mode === "time" || ms > 3600000
    ? alarmTime(a)
    : ms < 60000
      ? "<1m"
      : Math.ceil(ms / 60000) + "m";
}
export function dayLabel(date: Date, now = new Date()) {
  if (date.toDateString() === now.toDateString()) return "";
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  return tomorrow.toDateString() === date.toDateString()
    ? "Tomorrow"
    : date.toLocaleDateString("en-US", { weekday: "short" });
}
export function formatHudSuccess(p: ParsedAlarm, now = new Date()) {
  const day = dayLabel(p.triggerAt, now);
  if (+p.triggerAt - +now > 86400000) {
    const d = p.triggerAt;
    return (
      "Alarm set · " +
      formatTime24(d) +
      " " +
      day +
      (+d - +now >= 7 * 86400000
        ? " " + (d.getMonth() + 1) + "/" + d.getDate()
        : "")
    );
  }
  return (
    "Alarm set · " +
    formatTime24(p.triggerAt) +
    (day ? " " + (day === "Tomorrow" ? "tomorrow" : day) : "") +
    (p.rolledOverToTomorrow
      ? " (today's has passed)"
      : " — " + formatCountdown(p.triggerAt, now))
  );
}
export function formatRowAccessories(
  a: Alarm,
  now = new Date(),
  settings = DEFAULT_SETTINGS,
) {
  const tag = a.tags.length
    ? "#" + a.tags[0] + (a.tags.length > 1 ? " +" + (a.tags.length - 1) : "")
    : undefined;
  const date = new Date(a.nextTriggerAt ?? 0);
  const status = {
    ringing: "Ringing",
    scheduled:
      (a.recurrence.kind !== "none" &&
      a.lastMissedAt &&
      +now - Date.parse(a.lastMissedAt) < 86400000
        ? "Missed · "
        : "") +
      (a.skippedUntil ? "Skipped · " : "") +
      (+date - +now >= 86400000
        ? dayLabel(date, now)
        : formatCountdown(date, now)),
    snoozed: "Snoozed · " + formatCountdown(date, now),
    auto_snoozing:
      "Auto " +
      formatSnoozeProgress(
        a.autoSnoozeCount,
        a.autoSnoozeMaxCount ?? settings.autoSnoozeMaxCount,
      ) +
      " · " +
      alarmTime(a),
    missed: "Missed",
    disabled: "Off",
    completed: "Completed",
  }[a.status];
  return { tag, repeat: formatRecurrenceShort(a.recurrence), status };
}
export function partitionAlarmsForList(
  alarms: Alarm[],
  now = new Date(),
  search = false,
) {
  const visible = alarms
    .filter(
      (a) =>
        a.status !== "completed" ||
        +now - Date.parse(a.completedAt!) < 86400000,
    )
    .sort((a, b) =>
      (a.nextTriggerAt ?? "").localeCompare(b.nextTriggerAt ?? ""),
    );
  const group = (a: Alarm) =>
    !a.enabled
      ? 3
      : a.status === "ringing"
        ? 0
        : Date.parse(a.nextTriggerAt!) - +now < 86400000
          ? 1
          : 2;
  return ["Ringing", "Next 24 Hours", "Later", "Off"]
    .map((title, i) => ({
      title: visible.length === 1 && !search ? undefined : title,
      rows: visible.filter((a) => group(a) === i),
    }))
    .filter((s) => s.rows.length);
}
export function listIntent(alarms: Alarm[], input: string, now = new Date()) {
  const parsed = parseAlarmInput(input, now);
  const q = input.trim().replace(/^@/, "").toLowerCase();
  const matches = alarms.filter((a) => {
    if (
      a.status === "completed" &&
      +now - Date.parse(a.completedAt!) >= 86400000
    )
      return false;
    const haystack = [alarmTime(a), a.title, ...a.tags.map((t) => "#" + t)]
      .join(" ")
      .toLowerCase();
    if (haystack.includes(q)) return true;
    if (!parsed.ok || parsed.value.isRelative) return false;
    const p = parsed.value;
    return (
      alarmTime(a) === formatTime24(p) &&
      a.title.toLowerCase().includes(p.title.toLowerCase()) &&
      p.tags.every((t) =>
        a.tags.some((tag) => tag.toLowerCase() === t.toLowerCase()),
      )
    );
  });
  return {
    parsed,
    matches,
    createFirst: parsed.ok && (parsed.value.explicitCreate || !matches.length),
  };
}
export function formatAlertPayload(
  rows: Alarm[],
  s: AlarmSettings,
  now = new Date(),
) {
  const late = (a: Alarm) => +now - Date.parse(a.nextTriggerAt!) > 5000;
  const title = (a: Alarm) =>
    [formatTime24(a), a.title.trim()].filter(Boolean).join("  ");
  const detail = (a: Alarm) =>
    [
      a.tags.map((t) => "#" + t).join(" "),
      formatRecurrenceShort(a.recurrence),
      a.autoSnoozeCount
        ? formatSnoozeReminderLine(
            a.autoSnoozeCount,
            a.autoSnoozeMaxCount ?? s.autoSnoozeMaxCount,
          )
        : "",
      late(a)
        ? "Scheduled for " +
          alarmTime(a) +
          (rows.length === 1 ? " — your Mac was asleep" : "")
        : "",
    ]
      .filter(Boolean)
      .join(" · ");
  const first = rows[0];
  const multi = rows.length > 1;
  const headline = multi ? rows.length + " alarms" : title(first);
  const asleep = rows.some(late);
  const lines = multi
    ? rows.map((a) => [title(a), detail(a)].filter(Boolean).join(" · "))
    : [];
  const reminder = formatSnoozeReminderLine(
    first.autoSnoozeCount,
    first.autoSnoozeMaxCount ?? s.autoSnoozeMaxCount,
  );
  return {
    title: headline,
    headline,
    body: multi
      ? lines.join("\n") + (asleep ? "\n\nyour Mac was asleep" : "")
      : detail(first) ||
        "Return snoozes " + s.defaultSnoozeMinutes + " min · Esc dismisses",
    timeText: formatTime24(first),
    titleText: first.title.trim() || "Alarm",
    badgeText: multi
      ? headline.toUpperCase()
      : asleep
        ? "MISSED WHILE ASLEEP"
        : first.autoSnoozeCount
          ? reminder.toUpperCase()
          : "ALARM",
    tags: [
      ...first.tags.map((t) => "#" + t),
      formatRecurrenceShort(first.recurrence),
    ].filter(Boolean),
    lines: [
      ...lines.slice(1),
      ...(asleep
        ? [multi ? "Your Mac was asleep" : "Scheduled for " + alarmTime(first)]
        : []),
    ],
  };
}
export function formatSnoozeProgress(count: number, max: number | "unlimited") {
  return String(count) + (max === "unlimited" ? "" : "/" + max);
}
export function formatSnoozeReminderLine(
  count: number,
  max: number | "unlimited",
) {
  return "Reminder " + formatSnoozeProgress(count, max).replace("/", " of ");
}
export function truncate(text: string, limit: number) {
  const chars = [...text];
  return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : text;
}
export const buildAlarmSummary = (a: Alarm) =>
  [alarmTime(a), a.title.trim()].filter(Boolean).join(" ");
export function formatNext(a: Alarm, now = new Date()) {
  const d = new Date(a.nextTriggerAt!);
  return (
    [alarmTime(a), a.title.trim()].filter(Boolean).join("  ") +
    " · " +
    (dayLabel(d, now) || formatCountdown(d, now))
  );
}
export function formatMissed(a: Alarm, now = new Date()) {
  const d = new Date(a.lastMissedAt!),
    yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const when =
    d.toDateString() === now.toDateString()
      ? "Today"
      : d.toDateString() === yesterday.toDateString()
        ? "Yesterday"
        : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return (
    [formatTime24(a), a.title.trim()].filter(Boolean).join("  ") +
    " · Missed · " +
    when
  );
}
export function formatPreview(date: Date, now = new Date()) {
  return (
    [dayLabel(date, now), formatTime24(date)].filter(Boolean).join(" ") +
    " · " +
    formatCountdown(date, now)
  );
}
export function uniqueTags(rows: Alarm[]) {
  const tags = new Map<string, string>();
  for (const a of rows)
    for (const t of a.tags)
      if (!tags.has(t.toLowerCase())) tags.set(t.toLowerCase(), t);
  return [...tags.values()];
}
