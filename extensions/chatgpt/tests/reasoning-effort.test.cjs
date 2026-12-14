const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  REASONING_EFFORTS,
  parseReasoningEffort,
  resolveReasoningEffort,
  reasoningEffortLabel,
} = require("../src/utils/reasoning-effort.ts");

const model = (reasoningEffort, enableReasoningEffortChange = false, option = "gpt-6-luna") => ({
  option,
  reasoningEffort,
  enableReasoningEffortChange,
});

test("reasoning effort parsing accepts only the supported efforts", () => {
  assert.deepEqual(REASONING_EFFORTS, ["none", "minimal", "low", "medium", "high", "xhigh", "max"]);
  for (const effort of REASONING_EFFORTS) {
    assert.equal(parseReasoningEffort(effort), effort);
  }
  for (const value of [undefined, null, "", "Low", "xHigh", "minimal ", "x-high", "extreme", 2, {}]) {
    assert.equal(parseReasoningEffort(value), undefined);
  }
});

test("a model-level override wins over the global setting", () => {
  for (const effort of ["none", "minimal", "low", "medium", "high", "xhigh", "max"]) {
    assert.equal(resolveReasoningEffort(model(effort, true), "low"), effort);
    assert.equal(resolveReasoningEffort(model(effort, true), undefined), effort);
  }
});

test("an explicit gpt-6-astra none override still maps to low", () => {
  assert.equal(resolveReasoningEffort(model("none", true, "gpt-6-astra"), "high"), "low");
  assert.equal(resolveReasoningEffort(model("high", true, "gpt-6-astra"), "low"), "high");
  assert.equal(resolveReasoningEffort(model("none", false, "gpt-6-astra"), "high"), "high");
});

test("models without an override follow the global setting", () => {
  for (const effort of ["minimal", "low", "medium", "high", "xhigh", "max"]) {
    assert.equal(resolveReasoningEffort(model("high"), effort), effort);
  }
  assert.equal(
    resolveReasoningEffort(model("high"), "none"),
    undefined,
    "global none leaves the effort to the provider",
  );
  assert.equal(resolveReasoningEffort(model("high"), undefined), undefined, "an absent preference leaves the effort");
  assert.equal(resolveReasoningEffort(model("high"), "unsupported"), undefined);
});

test("the model list shows where the effective effort comes from", () => {
  assert.equal(reasoningEffortLabel(model("high", true), "low"), "high");
  assert.equal(reasoningEffortLabel(model("none", true), "low"), "none");
  assert.equal(reasoningEffortLabel(model("medium"), "low"), "global: low");
  assert.equal(reasoningEffortLabel(model("medium"), "minimal"), "global: minimal");
  assert.equal(reasoningEffortLabel(model("medium"), "max"), "global: max");
  assert.equal(reasoningEffortLabel(model("medium"), undefined), "global: none");
  assert.equal(reasoningEffortLabel(model("medium"), "invalid"), "global: none");
});
