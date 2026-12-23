import assert from "node:assert/strict";
import test from "node:test";

import { formatRecentIssueText, parseRecentIssues, prependRecentIssue, serializeRecentIssues } from "./recent-issues";

test("parseRecentIssues returns an empty list for missing or invalid storage payloads", () => {
  assert.deepEqual(parseRecentIssues(undefined), []);
  assert.deepEqual(parseRecentIssues(""), []);
  assert.deepEqual(parseRecentIssues("{"), []);
  assert.deepEqual(parseRecentIssues("not-json"), []);
  assert.deepEqual(parseRecentIssues({ key: "TODO-1" }), []);
});

test("parseRecentIssues keeps valid issues, trims fields, and drops entries without a key", () => {
  assert.deepEqual(
    parseRecentIssues(
      JSON.stringify([
        { key: " TODO-1 ", summary: " First task " },
        { key: "", summary: "Missing key" },
        { summary: "Also missing key" },
        { key: "TODO-2" },
        "skip-me",
        null,
      ]),
    ),
    [
      { key: "TODO-1", summary: "First task" },
      { key: "TODO-2", summary: "" },
    ],
  );
});

test("parseRecentIssues caps the stored list at five issues", () => {
  const issues = Array.from({ length: 7 }, (_, index) => ({
    key: `TODO-${index + 1}`,
    summary: `Task ${index + 1}`,
  }));

  assert.deepEqual(
    parseRecentIssues(issues).map((issue) => issue.key),
    ["TODO-1", "TODO-2", "TODO-3", "TODO-4", "TODO-5"],
  );
});

test("serializeRecentIssues round-trips a sanitized list", () => {
  const serialized = serializeRecentIssues([
    { key: " TODO-1 ", summary: " First " },
    { key: "", summary: "Skip" },
    { key: "TODO-2", summary: "Second" },
  ]);

  assert.equal(
    serialized,
    JSON.stringify([
      { key: "TODO-1", summary: "First" },
      { key: "TODO-2", summary: "Second" },
    ]),
  );
});

test("prependRecentIssue puts the newest issue first and deduplicates by key", () => {
  const next = prependRecentIssue(
    [
      { key: "TODO-1", summary: "Old first" },
      { key: "TODO-2", summary: "Second" },
    ],
    { key: "TODO-1", summary: "Updated first" },
  );

  assert.deepEqual(next, [
    { key: "TODO-1", summary: "Updated first" },
    { key: "TODO-2", summary: "Second" },
  ]);
});

test("prependRecentIssue ignores empty keys and respects the max length", () => {
  const issues = Array.from({ length: 5 }, (_, index) => ({
    key: `TODO-${index + 1}`,
    summary: `Task ${index + 1}`,
  }));

  assert.deepEqual(prependRecentIssue(issues, { key: "  ", summary: "Nope" }), issues);
  assert.deepEqual(
    prependRecentIssue(issues, { key: "TODO-6", summary: "Newest" }).map((issue) => issue.key),
    ["TODO-6", "TODO-1", "TODO-2", "TODO-3", "TODO-4"],
  );
});

test("formatRecentIssueText shows the Tracker URL and optional summary", () => {
  assert.equal(
    formatRecentIssueText({ key: "TODO-101", summary: "Ship it" }, "https://tracker.yandex.ru/"),
    "Ship it — https://tracker.yandex.ru/TODO-101",
  );
  assert.equal(
    formatRecentIssueText({ key: "TODO-102", summary: "" }, "https://tracker.yandex.ru"),
    "https://tracker.yandex.ru/TODO-102",
  );
});
