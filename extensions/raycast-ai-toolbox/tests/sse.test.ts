import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSSEAccumulator,
  parseChunk,
  StreamDelta,
} from "../src/lib/sse";

function collect() {
  const deltas: StreamDelta[] = [];
  const acc = createSSEAccumulator((d) => deltas.push(d));
  return { deltas, acc };
}

test("parseChunk: content only", () => {
  const d = parseChunk('{"choices":[{"delta":{"content":"Hi"}}]}');
  assert.deepEqual(d, { content: "Hi" });
});

test("parseChunk: reasoning kept separate from content", () => {
  const d = parseChunk(
    '{"choices":[{"delta":{"content":"ans","reasoning_content":"why"}}]}',
  );
  assert.equal(d.content, "ans");
  assert.equal(d.reasoning, "why");
});

test("parseChunk: refusal maps to content, finish_reason=length sets truncated", () => {
  const refusal = parseChunk('{"choices":[{"delta":{"refusal":"no"}}]}');
  assert.equal(refusal.content, "no");
  const truncated = parseChunk(
    '{"choices":[{"delta":{"content":"x"},"finish_reason":"length"}]}',
  );
  assert.equal(truncated.truncated, true);
});

test("parseChunk: throws on inline provider error", () => {
  assert.throws(
    () => parseChunk('{"error":{"message":"boom"}}'),
    /boom/,
  );
});

test("parseChunk: throws on invalid JSON", () => {
  assert.throws(() => parseChunk("{not json"), /invalid streaming JSON/);
});

test("accumulator: dispatches on blank line and stops at [DONE]", () => {
  const { deltas, acc } = collect();
  acc.push('data: {"choices":[{"delta":{"content":"A"}}]}\n\n');
  acc.push('data: {"choices":[{"delta":{"content":"B"}}]}\n\n');
  acc.push("data: [DONE]\n\n");
  assert.deepEqual(
    deltas.map((d) => d.content),
    ["A", "B"],
  );
  assert.equal(acc.done, true);
});

test("accumulator: reassembles a data line split across chunks", () => {
  const { deltas, acc } = collect();
  acc.push('data: {"choices":[{"delta":{"content":"Hel');
  acc.push('lo"}}]}\n');
  acc.push("\n");
  acc.flush();
  assert.equal(deltas[0]?.content, "Hello");
});

test("accumulator: handles CRLF line endings", () => {
  const { deltas, acc } = collect();
  acc.push('data: {"choices":[{"delta":{"content":"ok"}}]}\r\n\r\n');
  assert.equal(deltas[0]?.content, "ok");
});

test("accumulator: separates reasoning stream into its own field", () => {
  const { deltas, acc } = collect();
  acc.push(
    'data: {"choices":[{"delta":{"reasoning_content":"think"}}]}\n\n',
  );
  acc.push('data: {"choices":[{"delta":{"content":"answer"}}]}\n\n');
  assert.equal(deltas[0]?.reasoning, "think");
  assert.equal(deltas[0]?.content, undefined);
  assert.equal(deltas[1]?.content, "answer");
});
