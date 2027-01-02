import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { calendar_v3 } from "@googleapis/calendar";
import type { EventWithLabel } from "./calendar-resources";
import {
  addOrganizer,
  applyImportedEventLabel,
  buildAllDayDateRange,
  buildEventResource,
  serializeEvent,
} from "./events";

describe("addOrganizer", () => {
  const calendar = {
    calendars: { get: async () => ({ data: { id: "me@example.com" } }) },
  } as unknown as calendar_v3.Calendar;
  const me = { email: "me@example.com", responseStatus: "accepted" };
  const guest = { email: "guest@example.com" };

  it("adds the organizer as an accepted guest on their primary calendar", async () => {
    assert.deepEqual(await addOrganizer(calendar, "primary", [guest]), [me, guest]);
    assert.deepEqual(await addOrganizer(calendar, "me@example.com", [guest]), [me, guest]);
  });

  it("lists the organizer once and keeps their response", async () => {
    assert.deepEqual(await addOrganizer(calendar, "primary", [guest, { email: "Me@example.com" }]), [me, guest]);
    const declined = { email: "me@example.com", responseStatus: "declined" };
    assert.deepEqual(await addOrganizer(calendar, "primary", [guest, declined]), [declined, guest]);
  });

  it("leaves other calendars and events without guests alone", async () => {
    assert.deepEqual(await addOrganizer(calendar, "team@group.calendar.google.com", [guest]), [guest]);
    assert.deepEqual(await addOrganizer(calendar, "primary", []), []);
    assert.equal(await addOrganizer(calendar, "primary", undefined), undefined);
  });
});

describe("buildAllDayDateRange", () => {
  it("creates a one-day range with an exclusive next-day API end date", () => {
    assert.deepEqual(buildAllDayDateRange(new Date(2026, 6, 20)), {
      start: { date: "2026-07-20" },
      end: { date: "2026-07-21" },
    });
  });

  it("converts an inclusive multi-day UI range to an exclusive API end date", () => {
    assert.deepEqual(buildAllDayDateRange(new Date(2026, 6, 20), new Date(2026, 6, 22)), {
      start: { date: "2026-07-20" },
      end: { date: "2026-07-23" },
    });
  });

  it("rejects an end date before the start date", () => {
    assert.throws(
      () => buildAllDayDateRange(new Date(2026, 6, 22), new Date(2026, 6, 20)),
      /cannot be before the start date/,
    );
  });

  it("does not affect timed event payloads", () => {
    const event = buildEventResource(
      { title: "Sync", startDate: "2026-07-20T10:00:00+02:00", duration: 45 },
      { isCreate: true, defaultDurationMinutes: 30 },
    );
    assert.deepEqual(event.start, { dateTime: "2026-07-20T10:00:00+02:00" });
    assert.deepEqual(event.end, { dateTime: "2026-07-20T08:45:00.000Z" });
  });
});

describe("buildEventResource", () => {
  it("constructs timed and all-day schedules", () => {
    const timed = buildEventResource(
      { title: "Sync", startDate: "2026-07-20T10:00:00+02:00", duration: 45 },
      { isCreate: true, defaultDurationMinutes: 30 },
    );
    assert.deepEqual(timed.start, { dateTime: "2026-07-20T10:00:00+02:00" });
    assert.deepEqual(timed.end, { dateTime: "2026-07-20T08:45:00.000Z" });

    const allDay = buildEventResource(
      { title: "Offsite", startDate: "2026-07-20", allDay: true, durationDays: 2 },
      { isCreate: true },
    );
    assert.deepEqual(allDay.start, { date: "2026-07-20" });
    assert.deepEqual(allDay.end, { date: "2026-07-22" });
  });

  it("preserves an existing duration when only the start moves", () => {
    const body = buildEventResource(
      { startDate: "2026-07-21T14:00:00Z" },
      {
        existing: {
          start: { dateTime: "2026-07-20T09:00:00Z" },
          end: { dateTime: "2026-07-20T10:30:00Z" },
        },
      },
    );
    assert.equal(body.end?.dateTime, "2026-07-21T15:30:00.000Z");
  });

  it("omits untouched patch fields and keeps explicit clearing", () => {
    assert.deepEqual(buildEventResource({}, { existing: { summary: "Existing" } }), {});
    assert.deepEqual(buildEventResource({ description: "", location: "", recurrence: "", attendees: "", color: "" }), {
      description: "",
      location: "",
      attendees: [],
      recurrence: [],
      colorId: null,
    });
    assert.deepEqual(buildEventResource({ eventLabelId: "" }), { eventLabelId: "" });
  });

  it("categorizes and de-duplicates attendees", () => {
    const body = buildEventResource({
      requiredAttendees: "Alice <alice@example.com>",
      optionalAttendees: "bob@example.com",
      resourceAttendees: "room@example.com",
    });
    assert.deepEqual(body.attendees, [
      { email: "alice@example.com", optional: false, resource: false },
      { email: "bob@example.com", optional: true, resource: false },
      { email: "room@example.com", optional: false, resource: true },
    ]);
  });

  it("merges attendee edits with the existing guest list", () => {
    const body = buildEventResource(
      { requiredAttendees: "new@example.com, optional@example.com, room@example.com" },
      {
        existing: {
          attendees: [
            { email: "existing@example.com", responseStatus: "accepted" },
            { email: "optional@example.com", optional: true, responseStatus: "tentative" },
            { email: "room@example.com", resource: true, responseStatus: "accepted" },
          ],
        },
      },
    );
    assert.deepEqual(body.attendees, [
      { email: "existing@example.com", responseStatus: "accepted" },
      { email: "optional@example.com", optional: false, resource: false, responseStatus: "tentative" },
      { email: "room@example.com", optional: false, resource: false, responseStatus: "accepted" },
      { email: "new@example.com", optional: false, resource: false },
    ]);
  });

  it("changes existing attendees between required, optional, and resource categories", () => {
    const existing = {
      attendees: [
        { email: "optional@example.com", optional: true, responseStatus: "tentative" },
        { email: "resource@example.com", resource: true, responseStatus: "accepted" },
      ],
    };

    assert.deepEqual(
      buildEventResource({ requiredAttendees: "optional@example.com, resource@example.com" }, { existing }).attendees,
      [
        { email: "optional@example.com", optional: false, resource: false, responseStatus: "tentative" },
        { email: "resource@example.com", optional: false, resource: false, responseStatus: "accepted" },
      ],
    );
  });

  it("validates recurrence and reminder contracts", () => {
    assert.deepEqual(buildEventResource({ recurrence: "FREQ=WEEKLY;BYDAY=MO" }).recurrence, [
      "RRULE:FREQ=WEEKLY;BYDAY=MO",
    ]);
    assert.throws(() => buildEventResource({ recurrence: "DTSTART:20260720T090000Z" }), /must not include DTSTART/);
    assert.throws(() => buildEventResource({ recurrence: "RRULE:COUNT=4" }), /must include FREQ/);
    assert.throws(() => buildEventResource({ popupReminderMinutes: "ten" }), /invalid number/);
    assert.throws(
      () => buildEventResource({ useDefaultReminders: true, popupReminderMinutes: "10" }),
      /cannot be combined/,
    );
    assert.throws(
      () =>
        buildEventResource(
          {
            startDate: "2026-07-20T09:00:00Z",
            duration: 30,
            recurrence: "RRULE:FREQ=DAILY",
          },
          { isCreate: true },
        ),
      /timeZone is required/,
    );
  });

  it("rejects custom labels combined with legacy colors", () => {
    assert.throws(() => buildEventResource({ eventLabelId: "label-1", color: "sage" }), /cannot be used together/);
  });
});

describe("serializeEvent", () => {
  it("returns rich event details and calculated durations", () => {
    const event: EventWithLabel = {
      id: "evt-1",
      iCalUID: "ical-1",
      summary: "Planning",
      start: { dateTime: "2026-07-20T09:00:00Z", timeZone: "Europe/Paris" },
      end: { dateTime: "2026-07-20T10:30:00Z" },
      attendees: [
        { email: "owner@example.com", self: true, responseStatus: "accepted" },
        { email: "guest@example.com", optional: true, responseStatus: "tentative" },
      ],
      colorId: "2",
      conferenceData: {
        conferenceId: "meet-1",
        conferenceSolution: { name: "Google Meet" },
        entryPoints: [{ entryPointType: "video", uri: "https://meet.google.com/abc" }],
      },
      reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 10 }] },
      htmlLink: "https://calendar.google.com/event?eid=evt-1",
      eventLabelId: "label-1",
    };
    const serialized = serializeEvent(event, "primary", [
      { id: "label-1", name: "Customer", backgroundColor: "#039be5" },
    ]);

    assert.equal(serialized.durationMinutes, 90);
    assert.equal(serialized.timeZone, "Europe/Paris");
    assert.deepEqual(serialized.color, { id: "2", name: "Sage" });
    assert.deepEqual(serialized.eventLabel, {
      id: "label-1",
      name: "Customer",
      backgroundColor: "#039be5",
    });
    assert.equal(serialized.attendees[1].optional, true);
    assert.equal(serialized.conference?.entryPoints?.[0].uri, "https://meet.google.com/abc");
    assert.equal(serialized.htmlLink, "https://calendar.google.com/event?eid=evt-1");
  });
});

describe("applyImportedEventLabel", () => {
  it("deletes the imported event when applying its label fails", async () => {
    const labelError = new Error("label failed");
    let deleted = false;
    await assert.rejects(
      () =>
        applyImportedEventLabel(
          async () => {
            throw labelError;
          },
          async () => {
            deleted = true;
          },
        ),
      labelError,
    );
    assert.equal(deleted, true);
  });

  it("warns against retrying when label application and cleanup both fail", async () => {
    const labelError = new Error("label failed");
    const cleanupError = new Error("cleanup failed");

    await assert.rejects(
      () =>
        applyImportedEventLabel(
          async () => {
            throw labelError;
          },
          async () => {
            throw cleanupError;
          },
        ),
      (error: AggregateError) => {
        assert.equal(
          error.message,
          "The event was imported, but label application and cleanup both failed. Do not retry.",
        );
        assert.deepEqual(error.errors, [labelError, cleanupError]);
        return true;
      },
    );
  });
});
