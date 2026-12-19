import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { historyNotice, parseJsonFromText, parseToolResult, readHistory, resourceMetadataUrl } from "./parse";

describe("parseToolResult", () => {
  it("reads structured JSON tool output", () => {
    const parsed = parseToolResult({
      jsonrpc: "2.0",
      id: 2,
      result: {
        structuredContent: { tasks: [{ id: "1", text: "Write" }] },
        content: [{ type: "text", text: '{"tasks":[]}' }],
      },
    });
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.deepEqual((parsed.data as { tasks: { text: string }[] }).tasks[0]?.text, "Write");
  });

  it("reads JSON embedded in a text content block", () => {
    const parsed = parseToolResult({
      result: { content: [{ type: "text", text: 'Here you go:\n{"tasks":[{"id":"a","text":"Ship"}]}' }] },
    });
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal((parsed.data as { tasks: { text: string }[] }).tasks[0]?.text, "Ship");
  });

  it("reads fenced JSON", () => {
    const parsed = parseJsonFromText('```json\n{"ok":true}\n```');
    assert.deepEqual(parsed, { ok: true });
  });

  it("does not throw on an unexpected payload", () => {
    const parsed = parseToolResult({
      result: { content: [{ type: "image", blob: 1 }], structuredContent: "not-json{{" },
    });
    assert.equal(parsed.ok, true);
  });

  it("reports malformed empty results instead of throwing", () => {
    const parsed = parseToolResult({ result: null });
    assert.equal(parsed.ok, false);
    if (parsed.ok) return;
    assert.equal(parsed.reason, "malformed");
  });

  it("surfaces tool errors and a notes-disabled message", () => {
    const parsed = parseToolResult({
      result: { isError: true, content: [{ type: "text", text: "Notes are turned off in Promethee." }] },
    });
    assert.equal(parsed.ok, false);
    if (parsed.ok) return;
    assert.match(parsed.message, /Turn notes on/);
  });

  it("surfaces JSON-RPC errors", () => {
    const parsed = parseToolResult({ error: { code: -32000, message: "rate limit" } });
    assert.equal(parsed.ok, false);
    if (parsed.ok) return;
    assert.equal(parsed.message, "rate limit");
  });
});

describe("history window", () => {
  it("reads window_start_ms and locked_before_window", () => {
    const history = readHistory({ window_start_ms: 1_700_000_000_000, locked_before_window: true });
    assert.equal(history.lockedBeforeWindow, true);
    const notice = historyNotice(history, () => "Nov 14, 2023");
    assert.match(notice ?? "", /Nov 14, 2023/);
    assert.match(notice ?? "", /Promethee plan/);
  });

  it("explains a locked window without a start time", () => {
    const notice = historyNotice({ lockedBeforeWindow: true }, () => "");
    assert.match(notice ?? "", /Older results are hidden/);
  });

  it("stays quiet when history is not limited", () => {
    assert.equal(
      historyNotice({}, () => ""),
      undefined
    );
  });
});

describe("resource metadata header", () => {
  it("parses the quoted resource_metadata URL", () => {
    assert.equal(
      resourceMetadataUrl('Bearer resource_metadata="https://mcp.promethee.io/.well-known/oauth-protected-resource"'),
      "https://mcp.promethee.io/.well-known/oauth-protected-resource"
    );
  });
});
