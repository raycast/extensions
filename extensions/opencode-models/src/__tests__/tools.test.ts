import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeToolResultOutput, prepareToolDefinitions, restoreToolName } from "../lib/tools.ts";

describe("tool normalisation and output mapping", () => {
  it("preserves short safe tool names and deterministically hashes long/unsafe names within 64 chars", () => {
    const longName = "raycast_super_long_extension_tool_name_exceeding_sixty_four_characters_easily_v1";
    const unsafeName = "linear.create:issue/v2";

    const prepared = prepareToolDefinitions({
      zeta_tool: { description: "Zeta", inputSchema: { type: "object", properties: { a: { type: "string" } } } },
      alpha_tool: { description: "Alpha" },
      [longName]: { description: "Long" },
      [unsafeName]: { description: "Unsafe" },
    });

    assert.equal(prepared.tools.length, 4);
    assert.equal(prepared.toWire.get("alpha_tool"), "alpha_tool");
    assert.equal(prepared.toWire.get("zeta_tool"), "zeta_tool");

    const wireLong = prepared.toWire.get(longName);
    assert.ok(wireLong && wireLong.length <= 64);
    assert.equal(restoreToolName(wireLong, prepared.fromWire), longName);

    const wireUnsafe = prepared.toWire.get(unsafeName);
    assert.ok(wireUnsafe && /^[a-zA-Z0-9_-]+$/.test(wireUnsafe) && wireUnsafe.length <= 64);
    assert.equal(restoreToolName(wireUnsafe, prepared.fromWire), unsafeName);
    assert.equal(restoreToolName(`rc_${wireUnsafe}`, prepared.fromWire), unsafeName);

    // Deterministically sorted by wireName for prompt cache stability
    const wireNames = prepared.tools.map((t) => t.wireName);
    assert.deepEqual(
      wireNames,
      [...wireNames].sort((a, b) => a.localeCompare(b)),
    );
  });

  it("normalises JSON, text, content, and error tool outputs into non-empty content", () => {
    assert.deepEqual(normalizeToolResultOutput({ type: "json", value: { ok: true } }), {
      isError: false,
      content: [{ type: "text", text: '{"ok":true}' }],
    });

    assert.deepEqual(normalizeToolResultOutput({ type: "text", value: "" }), {
      isError: false,
      content: [{ type: "text", text: "(empty)" }],
    });

    assert.deepEqual(normalizeToolResultOutput({ type: "error-text", value: "Permission denied" }), {
      isError: true,
      errorText: "Permission denied",
      content: [{ type: "text", text: "Permission denied" }],
    });

    assert.deepEqual(normalizeToolResultOutput({ type: "error-json", value: { code: 403 } }), {
      isError: true,
      errorText: '{"code":403}',
      content: [{ type: "text", text: '{"code":403}' }],
    });

    assert.deepEqual(normalizeToolResultOutput({ type: "content", value: [{ type: "text", text: "hi" }] }), {
      isError: false,
      content: [{ type: "text", text: "hi" }],
    });
  });
});
