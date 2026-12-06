import type { ScheduledChange } from "@nohead/sdk"
import { describe, expect, it } from "vitest"
import {
  initialTimes,
  nextHour,
  scheduleFailure,
  scheduleSummary,
  schedulesOf,
} from "./schedule"

function change(
  record_id: string,
  action: ScheduledChange["action"],
  at: string
): ScheduledChange {
  return { object: "scheduled_change", action, at, record_id, draft_id: null }
}

it("schedulesOf gathers each record's publish and unpublish, but not draft merges", () => {
  const schedules = schedulesOf([
    change("rec_1", "publish", "2026-12-05T09:00:00Z"),
    change("rec_2", "merge", "2026-12-05T10:00:00Z"),
    change("rec_1", "unpublish", "2026-12-20T18:00:00Z"),
  ])
  expect([...schedules]).toEqual([
    [
      "rec_1",
      {
        publish_at: "2026-12-05T09:00:00Z",
        unpublish_at: "2026-12-20T18:00:00Z",
      },
    ],
  ])
})

describe("scheduleSummary", () => {
  // The test's own clock: 10:00 on Dec 4, in the machine's time zone.
  const now = new Date(2026, 11, 4, 10, 0).getTime()
  const at = (day: number, hour: number) =>
    new Date(2026, 11, day, hour, 0).toISOString()

  it.each([
    [
      "today",
      { publish_at: at(4, 15), unpublish_at: null },
      /^Publishes today at \S/,
    ],
    [
      "tomorrow",
      { publish_at: null, unpublish_at: at(5, 9) },
      /^Unpublishes tomorrow at \S/,
    ],
    [
      "both, a later day by its date",
      { publish_at: at(4, 15), unpublish_at: at(20, 18) },
      /^Publishes today at .+ · Unpublishes (?!today|tomorrow)\S.* at \S/,
    ],
  ])("says %s", (_, schedule, summary) => {
    expect(scheduleSummary(schedule, now)).toMatch(summary)
  })

  it("is nothing without a schedule", () => {
    expect(scheduleSummary(null, now)).toBeNull()
    expect(
      scheduleSummary({ publish_at: null, unpublish_at: null }, now)
    ).toBeNull()
  })
})

describe("initialTimes", () => {
  // The test's own clock: 10:20 on Dec 4, in the machine's time zone.
  const now = new Date(2026, 11, 4, 10, 20)
  const eleven = new Date(2026, 11, 4, 11, 0)
  const later = "2026-12-20T18:00:00.000Z"

  it.each([
    [
      "unpublished, nothing scheduled: publish at the next hour",
      null,
      false,
      { publishAt: eleven, unpublishAt: null },
    ],
    [
      "live, nothing scheduled: unpublish at the next hour",
      null,
      true,
      { publishAt: null, unpublishAt: eleven },
    ],
    [
      "unpublished, only an unpublish scheduled: no publish is suggested",
      { publish_at: null, unpublish_at: later },
      false,
      { publishAt: null, unpublishAt: new Date(later) },
    ],
    [
      "live, scheduled: the schedule as it is",
      { publish_at: null, unpublish_at: later },
      true,
      { publishAt: null, unpublishAt: new Date(later) },
    ],
  ])("%s", (_, schedule, published, expected) => {
    expect(initialTimes(schedule, published, now)).toEqual(expected)
  })

  it("starts the next day just before midnight", () => {
    expect(nextHour(new Date(2026, 11, 4, 23, 40))).toEqual(
      new Date(2026, 11, 5, 0, 0)
    )
  })
})

describe("scheduleFailure", () => {
  it.each([
    [
      "Could not be published: Record validation failed (slug: is taken)",
      "Record validation failed (slug: is taken).",
    ],
    [
      "Was due while the collection was deleted",
      "Was due while the collection was deleted.",
    ],
    ["Could not be unpublished: it was deleted.", "It was deleted."],
  ])("%s", (lastError, expected) => {
    expect(scheduleFailure(lastError)).toBe(expected)
  })
})
