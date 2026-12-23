import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCreateIssueBody,
  buildTrackerIssueUrl,
  filterActiveSprints,
  getComponentTitle,
  getComponentValue,
  formatSprintDate,
  getSprintApiId,
  getSprintFormValue,
  parseTrackerErrorResponse,
} from "./tracker";

test("buildCreateIssueBody omits empty optional fields", () => {
  assert.deepEqual(
    buildCreateIssueBody(
      {
        summary: "Task summary",
        description: "",
        components: ["frontend", "backend"],
        sprint: "",
      },
      "TODO",
    ),
    {
      summary: "Task summary",
      queue: "TODO",
      components: [{ id: "frontend" }, { id: "backend" }],
    },
  );
});

test("filterActiveSprints removes archived and completed sprints", () => {
  assert.deepEqual(
    filterActiveSprints([
      { id: "1", name: "Current", status: "active" },
      { id: "2", name: "Done", status: "completed" },
      { id: "3", name: "Archive", status: "archived" },
      { id: "4", name: "Planned", status: "planned" },
    ]),
    [
      { id: "1", name: "Current", status: "active" },
      { id: "4", name: "Planned", status: "planned" },
    ],
  );
});

test("buildTrackerIssueUrl joins base URL and issue key safely", () => {
  assert.equal(buildTrackerIssueUrl("https://tracker.yandex.ru/", "TODO-101"), "https://tracker.yandex.ru/TODO-101");
});

test("parseTrackerErrorResponse prefers structured error details", async () => {
  const response = new Response(JSON.stringify({ errors: ["Summary is required"] }), {
    status: 400,
    statusText: "Bad Request",
    headers: {
      "content-type": "application/json",
    },
  });

  const error = await parseTrackerErrorResponse(response);

  assert.equal(error.message, "Bad Request: Summary is required");
  assert.equal(error.status, 400);
});

test("component helpers fall back to non-empty fields and coerce numbers safely", () => {
  assert.equal(getComponentValue({ id: "" as never, name: "M&A", display: "" }), "M&A");
  assert.equal(getComponentTitle({ id: 123 as never, name: "" as never, display: "Finance" }), "Finance");
  assert.equal(getComponentValue({ id: 123 as never, name: "" as never, display: "" as never }), "123");
});

test("formatSprintDate uses US English and ignores empty or invalid values", () => {
  assert.equal(formatSprintDate("2026-03-15T12:00:00"), "Mar 15");
  assert.equal(formatSprintDate(""), "");
  assert.equal(formatSprintDate(undefined), "");
  assert.equal(formatSprintDate("not-a-date"), "");
});

test("sprint helpers use uuid-like values for form and numeric id for API", () => {
  const sprint = {
    id: "351315",
    name: "Sprint",
    status: "active",
    uuid: "22D5094E-7F94-42E0-9460-086F458D78FF",
  };

  assert.equal(getSprintFormValue(sprint), "22D5094E-7F94-42E0-9460-086F458D78FF");
  assert.equal(getSprintApiId(sprint), "351315");
});
