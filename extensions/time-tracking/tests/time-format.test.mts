import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { formatISOLocal } from "../src/timeFormat.ts";

describe("formatISOLocal", () => {
  const ms = Date.UTC(2026, 10, 20, 17, 30, 0);

  it("appends an offset suffix matching the ISO 8601 pattern", () => {
    assert.match(formatISOLocal(ms), /[+-]\d{2}:\d{2}$/);
  });

  it("round-trips to the exact same instant", () => {
    assert.equal(Date.parse(formatISOLocal(ms)), ms);
  });

  it("suffix matches the system offset for that instant", () => {
    const offsetMinutes = -new Date(ms).getTimezoneOffset();
    const sign = offsetMinutes >= 0 ? "+" : "-";
    const abs = Math.abs(offsetMinutes);
    const expected = `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
    assert.ok(formatISOLocal(ms).endsWith(expected));
  });

  it("is +00:00 in UTC and negative west of Greenwich", () => {
    const offsetMinutes = -new Date(ms).getTimezoneOffset();
    if (offsetMinutes === 0) {
      assert.ok(formatISOLocal(ms).endsWith("+00:00"));
    } else if (offsetMinutes < 0) {
      assert.match(formatISOLocal(ms), /-\d{2}:\d{2}$/);
    } else {
      assert.match(formatISOLocal(ms), /\+\d{2}:\d{2}$/);
    }
  });
});
