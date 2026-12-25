import assert from "node:assert/strict";
import { test } from "node:test";
import { agentIcon } from "../src/agent-icon.ts";

test("official assets take priority over installed applications", () => {
  assert.equal(agentIcon("Claude Code", "/assets", () => true), "claude-rounded.svg");
  assert.equal(agentIcon("Pi", "/assets", () => true), "pi-favicon.svg");
  assert.deepEqual(agentIcon("Codex", "/assets", () => true), {
    source: { light: "openai-black.svg", dark: "openai-white.svg" },
  });
});

test("a missing asset falls back to a local application, then Rex", () => {
  for (const [name, app] of [["Codex", "Codex"], ["Claude Code", "Claude"], ["Pi", "Pi"]]) {
    const fileIcon = "/Applications/" + app + ".app";
    assert.deepEqual(agentIcon(name, "/assets", path => path === fileIcon), { fileIcon });
    assert.equal(agentIcon(name, "/assets", () => false), "rex.png");
  }
  assert.equal(agentIcon("Other", "/assets", () => true), "rex.png");
});
