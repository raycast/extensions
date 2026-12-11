import { describe, expect, it } from "vitest";
import { freshnessLabel } from "../useFetchedAt";

describe("freshnessLabel", () => {
  const at = new Date("2026-09-16T10:00:00Z");

  it("says so while a read is in flight, whatever the last one said", () => {
    expect(freshnessLabel(at, true)).toBe("Refreshing…");
  });

  it("reads as current for the first three quarters of a minute", () => {
    expect(freshnessLabel(at, false, new Date("2026-09-16T10:00:30Z"))).toBe(
      "Updated just now",
    );
  });

  it("counts minutes after that", () => {
    expect(freshnessLabel(at, false, new Date("2026-09-16T10:05:00Z"))).toBe(
      "Updated 5m ago",
    );
  });

  it("switches to hours rather than counting to ninety", () => {
    expect(freshnessLabel(at, false, new Date("2026-09-16T12:10:00Z"))).toBe(
      "Updated 2h ago",
    );
  });

  /// Rounds UP through the half hour, deliberately. This says how stale the
  /// list is, and a figure that understates that is worse than one that
  /// overstates it.
  it("rounds a half hour up rather than down", () => {
    expect(freshnessLabel(at, false, new Date("2026-09-16T12:30:00Z"))).toBe(
      "Updated 3h ago",
    );
  });

  /// A clock that has gone backwards must not report the future.
  it("never reports a negative age", () => {
    expect(freshnessLabel(at, false, new Date("2026-09-16T09:59:00Z"))).toBe(
      "Updated just now",
    );
  });

  it("says nothing before the first read has landed", () => {
    expect(freshnessLabel(null, false)).toBe("");
  });
});
