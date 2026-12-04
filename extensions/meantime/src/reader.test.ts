import assert from "node:assert/strict";
import { test } from "node:test";

import { DateTime, Settings } from "luxon";

import { readAll } from "./reader.ts";

Settings.defaultZone = "America/Los_Angeles";
process.env.TZ = "America/Los_Angeles";
// Tuesday, November 24, 2026, 2:00 PM in Los Angeles.
const NOW = DateTime.fromISO("2026-11-24T22:00:00Z", { zone: "utc" });
const iso = (d: DateTime) => d.toUTC().toISO({ suppressMilliseconds: true });

// [what someone types or pastes, the moment it means in UTC, words the "how" includes]
const CASES: [string, string, string?][] = [
  // Epochs and their cousins
  ["1700000000", "2023-11-14T22:13:20Z", "Epoch seconds"],
  ["1700000000.5", "2023-11-14T22:13:20.500Z", "Epoch seconds"],
  ["1700000000123", "2023-11-14T22:13:20.123Z", "Epoch milliseconds"],
  ["1700000000123456", "2023-11-14T22:13:20.123Z", "Epoch microseconds"],
  ["1700000000123456789", "2023-11-14T22:13:20.123Z", "Epoch nanoseconds"],
  ["1287949737", "2010-10-24T19:48:57Z", "Epoch seconds"], // Rob's Bandolier test
  ["133444736000000000", "2023-11-14T22:13:20Z", "FILETIME"],
  ["13344473600000000", "2023-11-14T22:13:20Z", "WebKit"],
  ["175928847299117063", "2016-04-30T11:18:25.796Z", "Discord"], // Discord's own docs
  ["785000000", "2025-11-16T15:33:20Z", "Apple absolute time"],
  ["45254.5", "2023-11-24T12:00:00Z", "Excel"],
  ["2461368.5", "2026-11-24T00:00:00Z", "Julian day"],
  ["0x6553F100", "2023-11-14T22:13:20Z", "Hex, Epoch seconds"],
  ["20261124", "2026-11-24T00:00:00Z", "YYYYMMDD"],
  // IDs that carry a time
  ["6553f1000000000000000000", "2023-11-14T22:13:20Z", "MongoDB ObjectId"],
  ["018bcfe5-6800-7000-8000-000000000000", "2023-11-14T22:13:20Z", "UUID version 7"],
  ["C232AB00-9414-11EC-B3C8-9F6BDECED846", "2022-02-22T19:22:22Z", "UUID version 1"], // RFC 9562
  ["1EC9414C-232A-6B00-B3C8-9F6BDECED846", "2022-02-22T19:22:22Z", "UUID version 6"], // RFC 9562
  ["01ARYZ6S41TSV4RRFFQ69G5FAV", "2016-07-30T22:36:16.385Z", "ULID"], // the ULID spec's own pair
  // ISO 8601 and friends
  ["2026-11-24T14:00:00-08:00", "2026-11-24T22:00:00Z", "ISO 8601"],
  ["2026-11-24T14:00:00Z", "2026-11-24T14:00:00Z", "ISO 8601"],
  ["2026-11-24T14:00:00", "2026-11-24T14:00:00Z", "read as UTC"],
  ["2026-11-24 14:00:00", "2026-11-24T14:00:00Z", "Date and time, read as UTC"],
  ["2026-11-24 14:00:00,123", "2026-11-24T14:00:00.123Z", "log4j"],
  ["2026-11-24 14:00:00.123456789 -0800 PST m=+0.000123", "2026-11-24T22:00:00.123Z", "Go time"],
  ["2026-11-24 14:00:00.123-08", "2026-11-24T22:00:00.123Z"],
  ["2026-11-24", "2026-11-24T00:00:00Z", "Date"],
  ["2026-W48-2", "2026-11-24T00:00:00Z", "ISO week date"],
  ["2026-328", "2026-11-24T00:00:00Z", "Ordinal date"],
  ["20261124T140000Z", "2026-11-24T14:00:00Z"],
  ["261124140000Z", "2026-11-24T14:00:00Z", "X.509 UTCTime"],
  ["20261124140000Z", "2026-11-24T14:00:00Z", "X.509 GeneralizedTime"],
  // Email, HTTP, cookies, logs
  ["Tue, 24 Nov 2026 14:00:00 +0000", "2026-11-24T14:00:00Z"],
  ["Tue, 24 Nov 2026 14:00:00 GMT", "2026-11-24T14:00:00Z"],
  ["Tue, 24-Nov-2026 14:00:00 GMT", "2026-11-24T14:00:00Z"],
  ["24/Nov/2026:14:00:00 -0700", "2026-11-24T21:00:00Z", "Web server log"],
  ["I1124 14:00:00.123456", "2026-11-24T14:00:00Z", "klog"],
  ["Tue Nov 24 14:00:00 2026", "2026-11-24T14:00:00Z", "ctime, read as UTC"],
  ["Tue Nov 24 14:00:00 2026 -0800", "2026-11-24T22:00:00Z"],
  ["Tue Nov 24 14:00:00 PST 2026", "2026-11-24T22:00:00Z"],
  ["Nov 24 09:15:00", "2026-11-24T09:15:00Z", "syslog"],
  ["Dec 30 09:15:00", "2025-12-30T09:15:00Z", "syslog"],
  ["[Tue Nov 24 14:00:00.123456 2026]", "2026-11-24T14:00:00.123Z"],
  ["2026/11/24 14:00:00", "2026-11-24T14:00:00Z", "read as UTC"],
  ["11/24/2026 2:00:00 PM", "2026-11-24T22:00:00Z"],
  ["Tuesday, November 24, 2026 at 3:45:00 PM PST", "2026-11-24T23:45:00Z"],
  // A timestamp inside a line
  ["Nov 24 14:00:00 myhost sshd[123]: Failed password for root", "2026-11-24T14:00:00Z", "found in the line"],
  ['{"ts":"2026-11-24T14:00:00Z","msg":"login"}', "2026-11-24T14:00:00Z", "found in the line"],
  ['127.0.0.1 - - [24/Nov/2026:14:00:00 -0700] "GET / HTTP/1.1" 200', "2026-11-24T21:00:00Z", "found in the line"],
  ['{"exp":1700000000,"sub":"rob"}', "2023-11-14T22:13:20Z", "found in the line"],
  // Clock times, the ways people write them
  ["3pm", "2026-11-24T23:00:00Z", "3pm"],
  ["3 p.m.", "2026-11-24T23:00:00Z"],
  ["3PM", "2026-11-24T23:00:00Z"],
  ["15:30", "2026-11-24T23:30:00Z"],
  ["3:30p", "2026-11-24T23:30:00Z"],
  ["3.30pm", "2026-11-24T23:30:00Z"],
  ["15h30", "2026-11-24T23:30:00Z"],
  ["1530h", "2026-11-24T23:30:00Z"],
  ["at 3", "2026-11-24T23:00:00Z"],
  ["7:30", "2026-11-24T15:30:00Z"],
  ["noon", "2026-11-24T20:00:00Z"],
  ["midnight", "2026-11-24T08:00:00Z"],
  ["half past three", "2026-11-24T23:30:00Z"],
  ["quarter to five", "2026-11-25T00:45:00Z"],
  ["ten past four", "2026-11-25T00:10:00Z"],
  ["3 o'clock", "2026-11-24T23:00:00Z"],
  ["around 3ish", "2026-11-24T23:00:00Z"],
  ["3 in the afternoon", "2026-11-24T23:00:00Z"],
  ["8 tonight", "2026-11-25T04:00:00Z"],
  ["tonight", "2026-11-25T05:00:00Z"],
  ["this morning", "2026-11-24T17:00:00Z"],
  ["tomorrow morning", "2026-11-25T17:00:00Z"],
  ["last night", "2026-11-24T05:00:00Z"],
  ["eod", "2026-11-25T01:00:00Z"],
  ["end of day", "2026-11-25T01:00:00Z"],
  // Days and dates
  ["yesterday at 3pm", "2026-11-23T23:00:00Z", "Yesterday 3pm"],
  ["day after tomorrow 9am", "2026-11-26T17:00:00Z"],
  ["next tuesday 10am", "2026-12-01T18:00:00Z", "Next Tuesday"],
  ["friday", "2026-11-27T22:00:00Z"],
  ["thu 5pm ET", "2026-11-26T22:00:00Z"],
  ["last fri noon", "2026-11-20T20:00:00Z"],
  ["Nov 24th at 3", "2026-11-24T23:00:00Z"],
  ["november 24 2026 3:45pm", "2026-11-24T23:45:00Z", "Nov 24, 2026"],
  ["24 November 2026 15:45", "2026-11-24T23:45:00Z"],
  ["11/24/26 2:00 PM", "2026-11-24T22:00:00Z"],
  ["24/11/2026", "2026-11-24T08:00:00Z"],
  ["11/05/2026", "2026-11-05T08:00:00Z"],
  // Relative
  ["in 2h", "2026-11-25T00:00:00Z"],
  ["30m ago", "2026-11-24T21:30:00Z"],
  ["+1d", "2026-11-25T22:00:00Z"],
  ["-90 minutes", "2026-11-24T20:30:00Z"],
  ["an hour ago", "2026-11-24T21:00:00Z"],
  ["in half an hour", "2026-11-24T22:30:00Z"],
  ["an hour and a half ago", "2026-11-24T20:30:00Z"],
  ["2 days ago at 3pm", "2026-11-22T23:00:00Z"],
  ["3 hours from now", "2026-11-25T01:00:00Z"],
  ["1h30m", "2026-11-24T23:30:00Z"],
  ["in 1.5h", "2026-11-24T23:30:00Z"],
  ["next week", "2026-12-01T22:00:00Z"],
  // Zones
  ["3pm tokyo", "2026-11-25T06:00:00Z", "3pm in Tokyo"],
  ["3pm IST", "2026-11-25T09:30:00Z", "Kolkata (IST)"],
  ["9am Pacific Time", "2026-11-24T17:00:00Z"],
  ["3pm GMT+5:30", "2026-11-25T09:30:00Z"],
  ["5pm UTC-8", "2026-11-25T01:00:00Z"],
  ["noon london time", "2026-11-24T12:00:00Z"],
  ["15:30 in PT", "2026-11-24T23:30:00Z"],
  ["9am new york", "2026-11-24T14:00:00Z"],
  ["tomorrow 9am bangalore", "2026-11-26T03:30:00Z"],
  ["IST", "2026-11-24T22:00:00Z", "Now in Kolkata (IST)"],
  ["now", "2026-11-24T22:00:00Z", "Now"],
];

for (const [input, expected, how] of CASES) {
  test(`reads ${JSON.stringify(input)}`, () => {
    const [reading] = readAll(input, NOW);
    assert.ok(reading, `couldn't read ${input}`);
    assert.equal(iso(reading.moment), expected, `${input} was read as ${reading.how}`);
    if (how) assert.ok(reading.how.includes(how), `how was "${reading.how}", wanted it to include "${how}"`);
  });
}

test("nonsense reads as nothing", () => {
  for (const input of ["banana", "25pm", "3pm narnia", "3 days", "hello world"]) {
    assert.deepEqual(readAll(input, NOW), [], input);
  }
});

test("other readings come along for Read As", () => {
  const at3 = readAll("at 3", NOW);
  assert.equal(iso(at3[1].moment), "2026-11-24T11:00:00Z"); // 3am
  const usDate = readAll("11/05/2026", NOW);
  assert.ok(usDate.some((r) => iso(r.moment) === "2026-05-11T07:00:00Z")); // 11 May, day first
  const zoneless = readAll("2026-11-24T14:00:00", NOW);
  assert.equal(iso(zoneless[1].moment), "2026-11-24T22:00:00Z"); // read as local time
  assert.ok(readAll("1700000000", NOW).some((r) => r.how.startsWith("GPS")));
});
