import { CalendarDate, addDays, dateKey, parseHHMM, toCalendarDate, weekdayOf, zonedTimeToDate } from "./time";
import { CalendarData, EarlyClose, Market, SessionDef, SessionKind } from "./types";

export interface SessionInterval {
  kind: SessionKind;
  label: string;
  start: Date;
  end: Date;
  tradingDate: string; // YYYY-MM-DD market-local
}

export interface DayInfo {
  date: CalendarDate;
  key: string;
  /** Set when the market does not trade on this day. */
  closedReason?: string;
  isHoliday: boolean;
  earlyClose?: EarlyClose;
}

export type StatusKind = SessionKind | "closed";

/** The next time regular trading opens (while it's shut) or closes (while it's on). */
export interface RegularEvent {
  kind: "open" | "close";
  at: Date;
  /** When the span ending at `at` began: the session's open, or the previous regular close. */
  since?: Date;
}

export interface MarketStatus {
  kind: StatusKind;
  label: string;
  current?: SessionInterval;
  /** When the status next changes, and to what. */
  nextChange?: Date;
  nextKind?: StatusKind;
  nextLabel?: string;
  /** Independent future boundaries, including the next session after a lunch break. */
  nextRegularOpen?: Date;
  nextRegularClose?: Date;
  /** The next regular open or close, which countdowns and progress rings use. */
  nextEvent?: RegularEvent;
  /** Market-local today. */
  today: DayInfo;
  /** True during a midday break between two regular sessions. */
  isBreak?: boolean;
}

const EMPTY_CALENDAR: CalendarData = { completeYears: [], holidays: [], earlyCloses: [] };

export const KIND_LABEL: Record<StatusKind, string> = {
  pre: "Pre-market",
  regular: "Open",
  post: "After-hours",
  overnight: "Overnight",
  closed: "Closed",
};

function minutes(value: string): number {
  const { hour, minute } = parseHHMM(value);
  return hour * 60 + minute;
}

export function getDayInfo(market: Market, calendar: CalendarData | undefined, date: CalendarDate): DayInfo {
  const cal = calendar ?? EMPTY_CALENDAR;
  const key = dateKey(date);
  const holiday = cal.holidays.find((h) => h.date === key);
  if (holiday) return { date, key, closedReason: holiday.name, isHoliday: true };
  if (market.weekend.includes(weekdayOf(date))) return { date, key, closedReason: "Weekend", isHoliday: false };
  return { date, key, isHoliday: false, earlyClose: cal.earlyCloses.find((e) => e.date === key) };
}

function applyEarlyClose(sessions: SessionDef[], earlyClose: EarlyClose): SessionDef[] {
  const close = minutes(earlyClose.close);
  const regularEnd = Math.max(...sessions.filter((s) => s.kind === "regular").map((s) => minutes(s.end)));
  const shift = regularEnd - close;
  const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

  return sessions.flatMap((session): SessionDef[] => {
    if (session.kind === "regular") {
      if (minutes(session.start) >= close) return [];
      return [{ ...session, end: toHHMM(Math.min(minutes(session.end), close)) }];
    }
    if (session.kind === "post") {
      // Closing auctions and after-hours move earlier by the same amount, keeping their length.
      return [{ ...session, start: toHHMM(minutes(session.start) - shift), end: toHHMM(minutes(session.end) - shift) }];
    }
    return [session];
  });
}

export function sessionsForDay(
  market: Market,
  calendar: CalendarData | undefined,
  date: CalendarDate,
): SessionInterval[] {
  const info = getDayInfo(market, calendar, date);
  if (info.closedReason) return [];

  const defs = info.earlyClose ? applyEarlyClose(market.sessions, info.earlyClose) : market.sessions;
  return defs
    .filter((def) => !def.firstTradingDate || def.firstTradingDate <= info.key)
    .map((def) => {
      const startDate = addDays(date, def.startDayOffset ?? 0);
      const s = parseHHMM(def.start);
      const e = parseHHMM(def.end);
      const start = zonedTimeToDate(startDate, s.hour, s.minute, market.timeZone);
      let end = zonedTimeToDate(startDate, e.hour, e.minute, market.timeZone);
      if (end <= start) end = zonedTimeToDate(addDays(startDate, 1), e.hour, e.minute, market.timeZone);
      return { kind: def.kind, label: def.label ?? KIND_LABEL[def.kind], start, end, tradingDate: info.key };
    });
}

/** Every session overlapping [from, to], in order. */
export function intervalsBetween(
  market: Market,
  calendar: CalendarData | undefined,
  from: Date,
  to: Date,
): SessionInterval[] {
  const first = addDays(toCalendarDate(from, market.timeZone), -1);
  const last = addDays(toCalendarDate(to, market.timeZone), 1);
  const result: SessionInterval[] = [];
  for (let date = first; dateKey(date) <= dateKey(last); date = addDays(date, 1)) {
    for (const interval of sessionsForDay(market, calendar, date)) {
      if (interval.end > from && interval.start < to) result.push(interval);
    }
  }
  return result.sort((a, b) => a.start.getTime() - b.start.getTime());
}

const LOOKAHEAD_DAYS = 14;
/** Include the previous close even across a multi-day holiday and surrounding weekends. */
const LOOKBACK_DAYS = 14;

export function getStatus(market: Market, calendar: CalendarData | undefined, now: Date): MarketStatus {
  const horizon = new Date(now.getTime() + LOOKAHEAD_DAYS * 86400000);
  const intervals = intervalsBetween(market, calendar, new Date(now.getTime() - LOOKBACK_DAYS * 86400000), horizon);
  const today = getDayInfo(market, calendar, toCalendarDate(now, market.timeZone));

  const current = intervals.find((i) => i.start <= now && now < i.end);
  const nextRegularOpen = intervals.find((i) => i.kind === "regular" && i.start > now)?.start;
  const nextRegularClose = intervals.find((i) => i.kind === "regular" && i.end > now)?.end;
  let nextEvent: RegularEvent | undefined;
  if (current?.kind === "regular") {
    nextEvent = { kind: "close", at: current.end, since: current.start };
  } else if (nextRegularOpen) {
    const lastClose = intervals.filter((i) => i.kind === "regular" && i.end <= now).pop();
    nextEvent = { kind: "open", at: nextRegularOpen, since: lastClose?.end };
  }
  const base = { today, nextRegularOpen, nextRegularClose, nextEvent };

  if (current) {
    const following = intervals.find((i) => i.start.getTime() === current.end.getTime());
    return {
      ...base,
      kind: current.kind,
      label: current.label,
      current,
      nextChange: current.end,
      nextKind: following?.kind ?? "closed",
      nextLabel: following?.label ?? KIND_LABEL.closed,
    };
  }

  const next = intervals.find((i) => i.start > now);
  const previous = [...intervals].reverse().find((i) => i.end <= now);
  if (
    next &&
    previous &&
    next.kind === "regular" &&
    previous.kind === "regular" &&
    next.tradingDate === previous.tradingDate
  ) {
    return {
      ...base,
      kind: "closed",
      label: "Lunch break",
      isBreak: true,
      nextChange: next.start,
      nextKind: next.kind,
      nextLabel: next.label,
    };
  }
  return {
    ...base,
    kind: "closed",
    label: today.closedReason && today.closedReason !== "Weekend" ? `Closed · ${today.closedReason}` : "Closed",
    nextChange: next?.start,
    nextKind: next?.kind,
    nextLabel: next?.label,
  };
}

export function parseKey(key: string): CalendarDate {
  const [year, month, day] = key.split("-").map(Number);
  return { year, month, day };
}
