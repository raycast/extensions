import assert from "node:assert/strict";
import { test } from "node:test";
import holidays from "../data/holidays.json";
import definitions from "../data/markets.json";
import { eventProgress, marketOverview, upcomingEvents } from "../src/lib/events";
import {
  closureSummary,
  daysUntil,
  hasHolidayCoverage,
  holidayGroups,
  marketsById,
  selectDataVersion,
  toEntries,
} from "../src/lib/markets";
import { zonedParts } from "../src/lib/time";
import { intervalsBetween, parseKey, sessionsForDay } from "../src/lib/schedule";
import { dayBounds, renderGrid, SESSION_COLORS } from "../src/lib/timeline";
import { MarketsFile } from "../src/lib/types";

const { markets } = definitions as MarketsFile;
const { calendars } = holidays;
const select = (...ids: string[]) => marketsById(ids, markets);
const entries = (time: string, ...ids: string[]) => toEntries(select(...ids), calendars, new Date(time));
const ny = "America/New_York";

test("Tokyo's next open is its afternoon session, even while the morning session is open", () => {
  const pair = entries("2026-12-18T10:00+09:00", "TSE", "NYSE");
  const { nextOpen, nextClose } = marketOverview(pair);
  assert.equal(nextOpen?.entry.market.id, "TSE");
  assert.deepEqual(nextOpen?.at, new Date("2026-12-18T03:30Z"));
  assert.deepEqual(nextClose?.at, new Date("2026-12-18T02:30Z"));
  assert.equal(pair[0].status.nextEvent?.kind, "close");
  assert.deepEqual(
    upcomingEvents(pair).map((e) => e.kind),
    ["close", "open", "open", "close"],
  );
  assert.equal(upcomingEvents(pair, "nearest").length, 2);
});

test("lunch break and exact reopening use half-open session boundaries", () => {
  const [lunch] = entries("2026-12-18T11:30+09:00", "TSE");
  assert.equal(lunch.status.isBreak, true);
  assert.equal(lunch.status.nextEvent?.kind, "open");
  assert.equal(eventProgress(lunch.status.nextEvent!, new Date("2026-12-18T03:00Z")), 0.5);
  const [after] = entries("2026-12-18T12:30+09:00", "TSE");
  assert.equal(after.status.kind, "regular");
  assert.equal(after.status.nextEvent?.kind, "close");
});

test("a closed exchange still supplies the next close, accounting for a holiday and weekend", () => {
  const selected = entries("2026-12-25T12:00+05:30", "NSE");
  const { open, nextOpen, nextClose } = marketOverview(selected);
  assert.equal(open.length, 0);
  assert.deepEqual(nextOpen?.at, new Date("2026-12-28T03:45Z"));
  assert.deepEqual(nextClose?.at, new Date("2026-12-28T10:00Z"));
});

test("all pins count and compete for the first 12 event rows, including late pins", () => {
  const all = toEntries(markets, calendars, new Date("2026-12-18T00:10Z"));
  const { open, nextOpen } = marketOverview(all);
  assert.deepEqual(
    open.map((e) => e.market.id),
    ["TSE", "KRX", "ASX"],
  );
  assert.equal(nextOpen?.entry.market.id, "SGX");
  assert.equal(upcomingEvents(all).slice(0, 12)[0].entry.market.id, "SGX");
  assert.equal(upcomingEvents(all, "nearest").length, all.length);
  assert.deepEqual(marketOverview([]), { open: [], nextClose: undefined, nextOpen: undefined });
});

test("Thanksgiving in New York does not erase sessions from Kolkata's local day", () => {
  const localTimeZone = "Asia/Kolkata";
  for (const hour of ["01", "12"]) {
    const now = new Date(`2026-11-26T${hour}:00+05:30`);
    const [{ market, calendar, status }] = toEntries(select("NYSE"), calendars, now);
    const { start, end } = dayBounds(now, localTimeZone);
    const intervals = intervalsBetween(market, calendar, start, end);
    const holiday = status.today.isHoliday ? status.today.closedReason : undefined;
    const svg = renderGrid({
      rows: [{ label: "NYSE", intervals, holiday }],
      now,
      localTimeZone,
      appearance: "dark",
      hourFormat: "24h",
    });
    assert.equal(status.today.isHoliday, hour === "12");
    assert.ok(svg.includes(SESSION_COLORS.regular));
    assert.ok(svg.includes(SESSION_COLORS.post));
    assert.ok(!svg.includes("stroke-dasharray"));
  }
});

test("a day with no sessions still draws a dashed holiday row", () => {
  const svg = renderGrid({
    rows: [{ label: "NSE", intervals: [], holiday: "Christmas" }],
    now: new Date("2026-12-25T12:00Z"),
    localTimeZone: "Asia/Kolkata",
    appearance: "light",
    hourFormat: "24h",
  });
  assert.match(svg, /stroke-dasharray/);
  assert.match(svg, /Holiday · Christmas/);
});

test("early closes group by viewer date and use that date for the horizon and countdown", () => {
  const now = new Date("2026-12-22T12:00-05:00");
  const chosen = select("HKEX", "NYSE");
  const groups = holidayGroups(chosen, calendars, now, 1, ny);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].date, "2026-12-23");
  assert.equal(daysUntil(groups[0].date, now, ny), 1);
  assert.deepEqual(groups[0].markets[0].close, new Date("2026-12-23T23:00-05:00"));
  const both = holidayGroups(chosen, calendars, now, 2, ny).filter((g) => g.type === "early");
  assert.deepEqual(
    both.map((g) => g.date),
    ["2026-12-23", "2026-12-24"],
  );
  assert.equal(holidayGroups(chosen, calendars, new Date("2026-12-23T23:30-05:00"), 0, ny).length, 0);
  const [hk] = chosen;
  assert.deepEqual(closureSummary(hk, calendars.HONG_KONG, now).earlyClose?.at, groups[0].markets[0].close);
});

test("calendar coverage checks include partial years beyond New Year's Day", () => {
  const [market] = select("NSE");
  const now = new Date("2026-12-18T00:00Z");
  const calendar = { ...calendars.INDIA, completeYears: [2026] };
  assert.ok(hasHolidayCoverage(calendar, market, now, 5));
  assert.equal(hasHolidayCoverage(calendar, market, now, 90), false);
  assert.equal(closureSummary(market, calendar, now).complete, false);
  assert.equal(closureSummary(market, undefined, now).complete, false);
});

test("overnight sessions belong to the following trading date and skip holidays", () => {
  const [sunday] = entries("2026-03-08T20:00-04:00", "NYSE");
  assert.equal(sunday.status.kind, "overnight");
  assert.equal(sunday.status.current?.tradingDate, "2026-03-09");
  assert.deepEqual(sunday.status.nextRegularOpen, new Date("2026-03-09T13:30Z"));
  const [eve] = entries("2026-12-24T20:00-05:00", "NYSE");
  assert.equal(eve.status.kind, "closed");
  assert.deepEqual(eve.status.nextRegularOpen, new Date("2026-12-28T14:30Z"));
});

test("early closes truncate trading and long holiday breaks retain countdown progress", () => {
  const [us, uk] = entries("2026-12-24T17:59Z", "NYSE", "LSE");
  assert.deepEqual(us.status.nextRegularClose, new Date("2026-12-24T18:00Z"));
  const [later] = entries("2026-12-29T07:30Z", "LSE");
  assert.deepEqual(later.status.nextEvent?.since, new Date("2026-12-24T12:30Z"));
  assert.deepEqual(uk.status.nextRegularOpen, later.status.nextRegularOpen);
});

test("published exchange holidays replace approximate rules and include Lunar New Year breaks", () => {
  const [hk] = entries("2026-12-28T10:00+08:00", "HKEX");
  assert.equal(hk.status.kind, "regular");
  const [shanghai] = entries("2026-02-23T10:00+08:00", "SSE");
  assert.equal(shanghai.status.today.isHoliday, true);
  assert.deepEqual(shanghai.status.nextRegularOpen, new Date("2026-02-24T01:30Z"));
  for (const day of ["2026-02-16", "2026-06-03", "2026-07-17", "2026-09-25"]) {
    assert.equal(entries(day + "T10:00+09:00", "KRX")[0].status.today.isHoliday, true, day);
  }
  const [hkEve, sgEve] = entries("2027-02-05T11:00+08:00", "HKEX", "SGX");
  for (const { status } of [hkEve, sgEve]) assert.deepEqual(status.nextRegularClose, new Date("2027-02-05T04:00Z"));
  assert.deepEqual(hkEve.status.nextRegularOpen, new Date("2027-02-10T01:30Z"));
  assert.deepEqual(sgEve.status.nextRegularOpen, new Date("2027-02-09T01:00Z"));
});

test("Singapore's lunch break occurs only on full trading days", () => {
  const [full] = entries("2026-12-18T12:05+08:00", "SGX");
  assert.equal(full.status.isBreak, true);
  assert.deepEqual(full.status.nextRegularOpen, new Date("2026-12-18T05:00Z"));
  const [early] = entries("2026-12-24T12:05+08:00", "SGX");
  assert.equal(early.status.kind, "post");
  assert.deepEqual(early.status.nextRegularOpen, new Date("2026-12-28T01:00Z"));
});

test("an outdated default feed cannot replace the bundle, and a custom fork can", () => {
  const old = { version: 1 };
  const bundled = { version: 2 };
  const update = { version: 2 };
  assert.equal(selectDataVersion(undefined, bundled, false), bundled);
  assert.equal(selectDataVersion(old, bundled, false), bundled);
  assert.equal(selectDataVersion(update, bundled, false), update);
  assert.equal(selectDataVersion(old, bundled, true), old);
});

test("every bundled holiday and early close matches the generated schedule", () => {
  for (const market of markets) {
    const calendar = calendars[market.calendar as keyof typeof calendars];
    assert.ok(calendar, market.id);
    const days = calendar.holidays.map((h) => h.date);
    assert.deepEqual(days, [...new Set(days)].sort(), market.id);
    for (const { date } of calendar.holidays) {
      assert.deepEqual(sessionsForDay(market, calendar, parseKey(date)), [], market.id + " " + date);
    }
    for (const { date, close } of calendar.earlyCloses) {
      const regular = sessionsForDay(market, calendar, parseKey(date)).filter((i) => i.kind === "regular");
      const last = regular.at(-1);
      assert.ok(last, market.id + " " + date);
      const { hour, minute } = zonedParts(last.end, market.timeZone);
      assert.deepEqual([hour, minute], close.split(":").map(Number), market.id + " " + date);
      assert.ok(regular.every((session) => session.start < session.end && session.end <= last.end));
    }
  }
});
