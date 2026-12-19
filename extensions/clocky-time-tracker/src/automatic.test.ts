import { describe, expect, it } from "vitest";
import { idleMilliseconds } from "./activity";
import { automaticStep, trackingWindow } from "./automatic";
import { Session, WorkCalendar } from "./types";
import { getDaySummary, getWorkAndBreak } from "./utils";

const calendar: WorkCalendar = { schedule: { workDaysPerWeek: 5, targetHours: 8 }, leave: {}, previous: [] };
const monday = "2026-09-07";
const date = (time: string, day = monday) => new Date(day + "T" + time + ":00");
const iso = (time: string) => date(time).toISOString();
const minute = 60_000;
const open: Session = { id: "a", start: iso("08:00"), lastActivity: iso("12:00"), automatic: true, pauses: [] };
function sample(time: string, sessions: Session[] = [], idle = 0) {
  return {
    sessions,
    calendar,
    settings: { enabled: true },
    now: date(time),
    idleMs: idle * minute,
    window: "07:00-19:00",
  };
}

describe("Automatic work tracking", () => {
  it("uses elapsed idle time and fails closed on unrecognized output", () => {
    expect(idleMilliseconds('  "HIDIdleTime" = 3762630524375\n')).toBe(3762630);
    expect(idleMilliseconds('  "HIDIdleTime" = 0')).toBe(0);
    expect(idleMilliseconds('  "HIDIdleTime" = -10')).toBeUndefined();
    expect(idleMilliseconds("")).toBeUndefined();
  });
  it("only starts for sustained activity and backdates to the first observed input", () => {
    const first = automaticStep(sample("08:00"));
    expect(first.changed).toBeUndefined();
    const candidateIso = first.candidateIso;
    expect(automaticStep({ ...sample("08:01", [], 1), candidateIso }).changed).toBeUndefined();
    expect(automaticStep({ ...sample("08:01"), candidateIso }).changed).toMatchObject({
      automatic: true,
      start: iso("08:00"),
      lastActivity: iso("08:01"),
    });
    expect(automaticStep({ ...sample("09:00"), candidateIso }).changed).toBeUndefined();
  });
  it("respects leave, holidays, nonwork days, manual stops and the local window", () => {
    const base = { ...sample("08:01"), candidateIso: iso("08:00") };
    for (const leave of ["Sick Day", "Vacation", "Time Off in Lieu", "Public Holiday"] as const) {
      expect(automaticStep({ ...base, calendar: { ...calendar, leave: { [monday]: leave } } }).changed).toBeUndefined();
    }
    for (const settings of [{ enabled: false }, { enabled: true, stoppedOn: monday }]) {
      expect(automaticStep({ ...base, settings }).changed).toBeUndefined();
    }
    expect(automaticStep({ ...base, settings: { enabled: true, stoppedOn: "2026-09-06" } }).changed).toBeDefined();
    for (const window of ["09:00-17:00", "00:00-08:01", "08:01-17:00", "garbage", "19:00-07:00", "11:99-12:00"]) {
      expect(automaticStep({ ...base, window }).changed).toBeUndefined();
    }
    expect(trackingWindow("07:00-19:00", date("08:01"))).toEqual({ start: +date("07:00"), end: +date("19:00") });
    for (const day of ["2026-09-12", "2026-12-25"]) {
      const result = automaticStep({
        ...base,
        calendar: { ...calendar, plans: [{ from: monday, region: "BUND" }] },
        now: date("08:01", day),
        candidateIso: date("08:00", day).toISOString(),
      });
      expect(result.changed).toBeUndefined();
      expect(result.candidateIso).toBeUndefined();
    }
  });
  it("ignores brief inactivity, then deducts the whole break and resumes only after fresh activity", () => {
    expect(automaticStep(sample("12:09", [open], 9)).changed).toBeUndefined();
    const paused = automaticStep(sample("12:10", [open], 10)).changed!;
    expect(paused.pauses).toEqual([{ start: iso("12:00"), automatic: true }]);
    expect(open.pauses).toEqual([]);
    const first = automaticStep(sample("12:30", [paused]));
    expect(first.changed).toBeUndefined();
    const resumed = automaticStep({ ...sample("12:31", [paused]), candidateIso: first.candidateIso }).changed!;
    expect(resumed.pauses?.[0].end).toBe(iso("12:30"));
    expect(getWorkAndBreak(resumed, iso("12:31")).net).toBe(241 * minute);
  });
  it("does not turn a nine-minute gap into a break when the next refresh is delayed", () => {
    const result = automaticStep(sample("12:10", [open], 1));
    expect(result.checkpoint).toBe(iso("12:09"));
    expect(result.changed).toBeUndefined();
  });

  it("does not mistake the wake event for continuous work", () => {
    const wake = automaticStep(sample("12:35", [open]));
    expect(wake.changed?.pauses?.[0].start).toBe(iso("12:00"));
    expect(wake.candidateIso).toBe(iso("12:35"));
    const nextMorning = automaticStep({ ...sample("08:30", [open]), now: date("08:30", "2026-09-08") });
    expect(nextMorning.changed?.end).toBe(iso("12:00"));
    expect(nextMorning.changed?.lastActivity).toBeUndefined();
  });
  it("ends at the last input after an hour or at the end of the tracking window", () => {
    const paused = automaticStep(sample("12:10", [open], 10)).changed!;
    const end = automaticStep(sample("13:00", [paused], 60)).changed;
    expect(end).toMatchObject({ end: iso("12:00"), pauses: [] });
    const late = { ...open, lastActivity: iso("18:59") };
    expect(automaticStep(sample("19:00", [late])).changed?.end).toBe(iso("18:59"));
    expect(automaticStep({ ...sample("12:01", [open]), settings: { enabled: false } }).changed?.end).toBe(iso("12:00"));
  });
  it("never edits a manually started Session and never resumes a manual break", () => {
    expect(automaticStep(sample("15:00", [{ id: "m", start: iso("09:00") }])).changed).toBeUndefined();
    const manual = { ...open, pauses: [{ start: iso("12:00") }] };
    expect(automaticStep({ ...sample("14:01", [manual]), candidateIso: iso("14:00") }).changed).toBeUndefined();
  });
  it("keeps continuous overtime but does not restart after reaching the target", () => {
    const late = { ...open, lastActivity: iso("16:10") };
    expect(automaticStep(sample("16:11", [late])).checkpoint).toBe(iso("16:11"));
    const finished = { id: "m", start: iso("08:00"), end: iso("16:00") };
    expect(automaticStep({ ...sample("17:01", [finished]), candidateIso: iso("17:00") }).changed).toBeUndefined();
  });
  it("does not reuse a candidate across a manual entry, or invent work without an idle reading", () => {
    const recent = { id: "m", start: iso("08:00"), end: iso("08:31") };
    expect(automaticStep({ ...sample("08:32", [recent]), candidateIso: iso("08:30") }).changed).toBeUndefined();
    expect(
      automaticStep({ ...sample("08:01"), idleMs: undefined, candidateIso: iso("08:00") }).changed,
    ).toBeUndefined();
  });
  it("caps stale auto time in reports even before the next refresh after sleep", () => {
    const tomorrow = date("09:00", "2026-09-08");
    expect(getDaySummary([open], tomorrow, tomorrow.toISOString()).totals.net).toBe(0);
    expect(getDaySummary([open], date("08:00"), tomorrow.toISOString()).totals.net).toBe(240 * minute);
    expect(getWorkAndBreak(open, tomorrow.toISOString()).net).toBe(240 * minute);
  });
});
