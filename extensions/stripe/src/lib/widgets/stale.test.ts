import { describe, expect, it } from "vitest";
import { getStaleProps, isStale } from "@src/lib/widgets/stale";

const MIN = 60_000;
const now = Date.parse("2026-12-10T09:30:00Z");

describe("stale marking", () => {
  it("marks data older than two refresh intervals", () => {
    expect(isStale(now - 30 * MIN, "today", now)).toBe(false);
    expect(isStale(now - 31 * MIN, "today", now)).toBe(true);
    expect(isStale(now - 11 * MIN, "needs-attention", now)).toBe(true);
    expect(isStale(now - 59 * MIN, "balance", now)).toBe(false);
  });

  it("marks data kept after a failed refresh", () => {
    expect(isStale(now, "today", now, true)).toBe(true);
  });

  it("always names the account in the tooltip", () => {
    expect(getStaleProps({ updatedAt: now, widget: "today", label: "Acme GmbH · Live", now, detail: "Gross" })).toEqual(
      { tooltip: "Gross · Acme GmbH · Live" },
    );
    const stale = getStaleProps({ updatedAt: now - 60 * MIN, widget: "today", label: "Acme GmbH · Live", now });
    expect(stale.isStale).toBe(true);
    expect(stale.tooltip).toMatch(/^Acme GmbH · Live · Updated /);
  });
});
