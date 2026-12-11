import assert from "node:assert/strict";
import test from "node:test";
import { computeDeepWorkTimer, formatDurationMinutes, pickSavedPassage } from "../src/lib/format.ts";

test("computeDeepWorkTimer accounts for pausedSeconds and bell state", () => {
  const running = {
    sessionId: "s1",
    taskId: "t1",
    title: "Write docs",
    started: "2026-12-10T10:00:00.000Z",
    pausedAt: null,
    pausedSeconds: 300, // 5 min paused
    plannedMinutes: 25,
  };

  // Planned end = 10:00 + 5m paused + 25m planned = 10:30 UTC
  const beforeBell = computeDeepWorkTimer(running, Date.parse("2026-12-10T10:20:00.000Z"));
  assert.equal(beforeBell.endsAtMs, Date.parse("2026-12-10T10:30:00.000Z"));
  assert.equal(beforeBell.durationMs, 25 * 60_000);
  assert.equal(beforeBell.pausedAtMs, null);
  assert.equal(beforeBell.isBellReached, false);

  const atBell = computeDeepWorkTimer(running, Date.parse("2026-12-10T10:30:00.000Z"));
  assert.equal(atBell.isBellReached, true);

  const paused = computeDeepWorkTimer(
    { ...running, pausedAt: "2026-12-10T10:15:00.000Z" },
    Date.parse("2026-12-10T11:00:00.000Z"),
  );
  assert.equal(paused.pausedAtMs, Date.parse("2026-12-10T10:15:00.000Z"));
  assert.equal(paused.isBellReached, false);
});

test("formatDurationMinutes formats minutes and hours cleanly", () => {
  assert.equal(formatDurationMinutes(0), "0m");
  assert.equal(formatDurationMinutes(45), "45m");
  assert.equal(formatDurationMinutes(60), "1h");
  assert.equal(formatDurationMinutes(95), "1h 35m");
});

test("pickSavedPassage weights favorites 3x in all mode and filters strictly in favorites mode", () => {
  const passages = [
    { id: "1", text: "Fav quote", credit: "A", isHighlight: false, isFavorite: true },
    { id: "2", text: "Normal quote", credit: "B", isHighlight: true, isFavorite: false },
  ];

  // Pool in 'all' mode has length 4: [Fav, Fav, Fav, Normal]
  const seen = [0, 1, 2, 3].map((offset) => pickSavedPassage(passages, "all", 0, offset)?.id);
  assert.deepEqual(seen, ["1", "1", "1", "2"]);

  // Favorites filter only returns favorite passages
  const favOnly = [0, 1, 2].map((offset) => pickSavedPassage(passages, "favorites", 0, offset)?.id);
  assert.deepEqual(favOnly, ["1", "1", "1"]);

  // Empty favorites returns null
  assert.equal(pickSavedPassage([passages[1]], "favorites", 0, 0), null);
});
