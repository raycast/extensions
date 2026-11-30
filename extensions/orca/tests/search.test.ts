import assert from "node:assert/strict";
import { test } from "node:test";

import { readFileSync } from "node:fs";

import {
  formatSnippetMarkdown,
  parseSearchIndexStatus,
  parseSearchResponse,
} from "../src/search.ts";

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(`tests/fixtures/${name}.json`, "utf8")).result;
}

test("a search gives its hits, whether there are more, and how long it took", () => {
  const response = parseSearchResponse(fixture("search"));

  assert.equal(response.kind, "results");
  if (response.kind !== "results") return;
  assert.equal(response.hasMore, true);
  assert.equal(typeof response.durationMs, "number");
  assert.deepEqual(
    response.hits.map((hit) => [hit.agent, hit.sessionId]),
    [
      ["claude", "sess-0001"],
      ["codex", "sess-0002"],
    ],
  );
});

test("a hit with no session id cannot be told apart, so it is dropped", () => {
  const response = parseSearchResponse(fixture("search"));

  assert.equal(
    response.kind === "results" &&
      response.hits.some((hit) => hit.sessionId === ""),
    false,
  );
});

test("a hit carries its snippet, its role and where to resume it", () => {
  const response = parseSearchResponse(fixture("search"));
  const [first] = response.kind === "results" ? response.hits : [];

  assert.equal(first.title, "Fix the VAT rounding");
  assert.equal(first.snippet, "…the [[rounding]] helper drops a cent when…");
  assert.equal(first.evidenceRole, "assistant");
  assert.equal(first.updatedAt, Date.parse("2026-10-11T14:35:02.919Z"));
  assert.equal(
    first.resumeCommand,
    "cd '/Users/you/code/checkout' && claude --resume sess-0001",
  );
});

test("a hit with no title is named after its folder, and bad dates read as unknown", () => {
  const response = parseSearchResponse(fixture("search"));
  const second = response.kind === "results" ? response.hits[1] : undefined;

  assert.equal(second?.title, "api");
  assert.equal(second?.evidenceTimestamp, null);
  assert.equal(second?.resumeCommand, null);
  assert.equal(second?.filePath, null);
  assert.equal(second?.branch, null);
});

test("a search Orca cannot run says why", () => {
  assert.deepEqual(parseSearchResponse(fixture("search-unavailable")), {
    kind: "unavailable",
    reason: "disabled",
  });
});

test("the index status counts what is indexed, biggest agent first, empty ones left out", () => {
  const status = parseSearchIndexStatus(fixture("search-index-status"));

  assert.equal(status.enabled, true);
  assert.equal(status.phase, "indexing");
  assert.equal(status.filesIndexed, 120);
  assert.equal(status.filesDue, 300);
  assert.deepEqual(status.sessionsByAgent, [
    { agent: "claude", count: 80 },
    { agent: "pi", count: 12 },
    { agent: "codex", count: 3 },
    { agent: "grok", count: 3 },
  ]);
});

test("an index status that says nothing reads as disabled and idle", () => {
  assert.deepEqual(parseSearchIndexStatus(undefined), {
    enabled: false,
    phase: "idle",
    filesIndexed: 0,
    filesDue: 0,
    messagesIndexed: 0,
    sessionsByAgent: [],
  });
});

test("the words Orca marked as matching come out in bold", () => {
  assert.equal(
    formatSnippetMarkdown("fix the [[VAT]] and [[rounding]] bug"),
    "fix the **VAT** and **rounding** bug",
  );
});
