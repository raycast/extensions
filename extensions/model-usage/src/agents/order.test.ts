import assert from "node:assert/strict";
import test from "node:test";

import {
  activeFirst,
  agentMoves,
  DEFAULT_AGENT_ORDER,
  getInitialSelectedRowId,
  getRequestedSelectedRowId,
  isDefaultAgentId,
  parseStoredAgentOrder,
  resolveProviderId,
  sortByAgentOrder,
} from "./order.ts";
import type { AgentId } from "./types.ts";

test("sortByAgentOrder with the default order uses the canonical provider order and keeps provider accounts together", () => {
  const agents: Array<{ id: AgentId; rowId: string }> = [
    { id: "ollama", rowId: "ollama" },
    { id: "copilot", rowId: "copilot" },
    { id: "devin", rowId: "devin" },
    { id: "openrouter", rowId: "openrouter" },
    { id: "opencode-go", rowId: "opencode-go" },
    { id: "muse", rowId: "muse" },
    { id: "cursor", rowId: "cursor" },
    { id: "codex", rowId: "codex-1" },
    { id: "claude", rowId: "claude" },
    { id: "antigravity", rowId: "antigravity" },
    { id: "codex", rowId: "codex-2" },
  ];

  assert.deepEqual(
    sortByAgentOrder(agents, DEFAULT_AGENT_ORDER).map((agent) => agent.rowId),
    [...DEFAULT_AGENT_ORDER].flatMap((id) => (id === "codex" ? ["codex-1", "codex-2"] : [id])),
  );
});

test("sortByAgentOrder respects a saved user order and composite account row ids", () => {
  const agents = [
    { id: "cursor" },
    { id: "codex-account-1" },
    { id: "openrouter" },
    { id: "claude" },
    { id: "opencode-go-1" },
    { id: "antigravity" },
  ];

  assert.deepEqual(
    sortByAgentOrder(agents, ["openrouter", "opencode-go", "claude", "codex", "cursor", "antigravity"]).map(
      (agent) => agent.id,
    ),
    ["openrouter", "opencode-go-1", "claude", "codex-account-1", "cursor", "antigravity"],
  );
});

test("resolveProviderId maps row ids, including ids containing dashes, to their provider", () => {
  assert.equal(resolveProviderId("opencode-go-account-1"), "opencode-go");
  assert.equal(resolveProviderId("codex-account-1"), "codex");
  assert.equal(resolveProviderId("cursor"), "cursor");
  assert.equal(resolveProviderId("unknown-row"), undefined);
});

test("parseStoredAgentOrder merges missing providers after the saved order", () => {
  assert.deepEqual(
    parseStoredAgentOrder(JSON.stringify(["openrouter", "cursor"]), isDefaultAgentId, DEFAULT_AGENT_ORDER)?.slice(0, 2),
    ["openrouter", "cursor"],
  );
  assert.deepEqual(
    parseStoredAgentOrder(JSON.stringify(["zai", "cursor"]), isDefaultAgentId, DEFAULT_AGENT_ORDER)?.[0],
    "cursor",
  );
  assert.equal(parseStoredAgentOrder(undefined, isDefaultAgentId, DEFAULT_AGENT_ORDER), null);
  assert.equal(parseStoredAgentOrder("not-json", isDefaultAgentId, DEFAULT_AGENT_ORDER), null);
});

test("getInitialSelectedRowId selects the first visible provider in the saved user order", () => {
  const rows = [
    { agentId: "cursor" as AgentId, rowId: "cursor" },
    { agentId: "codex" as AgentId, rowId: "codex-account-1" },
    { agentId: "codex" as AgentId, rowId: "codex-account-2" },
    { agentId: "openrouter" as AgentId, rowId: "openrouter" },
  ];
  const savedOrder: AgentId[] = ["antigravity", "openrouter", "codex", "cursor"];

  assert.equal(getInitialSelectedRowId(rows, savedOrder), "openrouter");
});

test("getInitialSelectedRowId falls back to the first rendered row without a saved user order", () => {
  const rows = [
    { agentId: "cursor" as AgentId, rowId: "cursor" },
    { agentId: "antigravity" as AgentId, rowId: "antigravity" },
  ];

  assert.equal(getInitialSelectedRowId(rows), "cursor");
  assert.equal(getInitialSelectedRowId([]), undefined);
});

test("getRequestedSelectedRowId accepts dynamic account row IDs", () => {
  assert.equal(getRequestedSelectedRowId("codex-account-1"), "codex-account-1");
  assert.equal(getRequestedSelectedRowId(undefined), undefined);
});

test("active accounts lead both groups in the preferred order, independent of fetch order", () => {
  const active = new Set(["copilot", "opencode-go", "cursor", "claude", "muse"]);
  const rows = [...DEFAULT_AGENT_ORDER].reverse().map((id) => ({ id, active: active.has(id) }));
  const result = activeFirst(sortByAgentOrder(rows, DEFAULT_AGENT_ORDER), (row) => row.active);
  assert.deepEqual(
    result.map((row) => row.id),
    ["claude", "cursor", "opencode-go", "muse", "copilot", "codex", "antigravity", "devin", "openrouter", "ollama"],
  );
});

test("active accounts of one provider stay in sequence and an expired sibling moves below active providers", () => {
  const rows = [
    { id: "codex-work", active: false },
    { id: "codex-one", active: true },
    { id: "codex-two", active: true },
    { id: "claude", active: true },
  ];
  const ordered = sortByAgentOrder(rows, ["codex", "claude"]);
  const ids = () => activeFirst(ordered, (row) => row.active).map((row) => row.id);
  assert.deepEqual(ids(), ["codex-one", "codex-two", "claude", "codex-work"]);
  rows[0].active = true;
  assert.deepEqual(ids(), ["codex-work", "codex-one", "codex-two", "claude"]);
});

test("moves skip hidden providers and sibling accounts and never cross the activity boundary", () => {
  const order = ["claude", "codex", "antigravity", "cursor", "devin"] as const;
  const rows = [
    { agentId: "claude", active: true },
    { agentId: "claude", active: true },
    { agentId: "cursor", active: true },
    { agentId: "codex", active: false },
    { agentId: "devin", active: false },
  ] as const;
  const swap = ["cursor", "codex", "antigravity", "claude", "devin"];
  assert.deepEqual(agentMoves(order, rows, 0), { up: undefined, down: swap });
  assert.deepEqual(agentMoves(order, rows, 1), { up: undefined, down: swap });
  assert.deepEqual(agentMoves(order, rows, 2), { up: swap, down: undefined });
  assert.deepEqual(agentMoves(order, rows, 3), {
    up: undefined,
    down: ["claude", "devin", "antigravity", "cursor", "codex"],
  });
});
