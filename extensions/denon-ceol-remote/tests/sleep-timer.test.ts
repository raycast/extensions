import { expect, it } from "vitest";
import {
  remainingMinutes,
  timerDeadline,
  timerKey,
} from "../src/lib/sleep-timer";

it("rounds up until expiry and recalculates after reopening", () => {
  const end = timerDeadline("120", 1000);
  expect(remainingMinutes(end, 1000)).toBe(120);
  expect(remainingMinutes(end, 60999)).toBe(120);
  expect(remainingMinutes(end, 61000)).toBe(119);
  expect(remainingMinutes(end, end - 1)).toBe(1);
  expect(remainingMinutes(end, end)).toBe(0);
  expect(remainingMinutes(end, end + 1000)).toBe(0);
  expect(remainingMinutes(timerDeadline("off"), 1000)).toBe(0);
});

it("keeps receiver estimates separate", () => {
  const prefs = { host: "denon", port: 23, timeoutMs: 1500, maxSetVolume: 25 };
  expect(timerKey(prefs)).not.toBe(timerKey({ ...prefs, host: "other" }));
  expect(timerKey(prefs)).not.toBe(timerKey({ ...prefs, port: 24 }));
});
