import assert from 'node:assert/strict';
import test from 'node:test';
import { adjustDateForTimezone, extractTimezone, formatTimeInZone } from '../src/timezones.ts';

process.env.TZ = 'Asia/Taipei';

for (const [zone, input, utc, preview] of [
  ['PT', '2026-03-08T09:00', '2026-03-08T16:00Z', '9:00 AM'],
  ['PT', '2026-11-01T09:00', '2026-11-01T17:00Z', '9:00 AM'],
  ['PT', '2026-03-08T02:30', '2026-03-08T10:30Z', '3:30 AM'],
  ['PT', '2026-11-01T01:30', '2026-11-01T08:30Z', '1:30 AM'],
  ['AEST', '2026-10-04T00:30', '2026-10-03T14:30Z', '12:30 AM'],
  ['UTC+5:30', '2026-03-08T09:00', '2026-03-08T03:30Z', '9:00 AM'],
]) {
  test(`${input} ${zone} from Taipei`, () => {
    const { timezone } = extractTimezone(`Meeting ${zone}`);
    const instant = adjustDateForTimezone(new Date(input), timezone);
    assert.equal(instant.getTime(), Date.parse(utc));
    assert.equal(formatTimeInZone(instant, timezone), preview);
  });
}
