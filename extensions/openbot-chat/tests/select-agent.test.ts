import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { selectAgent } from "../src/lib/select-agent";

const zoe = { id: "agent-zoe", name: "Zoe", routines: [] };
const ada = { id: "agent-ada", name: "Ada", routines: [{ id: "routine-1", name: "Wake", active: true }] };
const agents = [zoe, ada];

describe("selectAgent", () => {
  it("uses the argument before the preference and the first agent", () => {
    const selection = selectAgent(agents, { argument: "ada", preference: "Zoe" });
    assert.equal(selection.ok, true);
    if (selection.ok) {
      assert.equal(selection.source, "argument");
      assert.equal(selection.agent.id, "agent-ada");
      assert.equal(selection.agent.name, "Ada");
    }
  });

  it("uses the preference when the argument is empty", () => {
    const selection = selectAgent(agents, { argument: "  ", preference: "agent-ada" });
    assert.equal(selection.ok, true);
    if (selection.ok) {
      assert.equal(selection.source, "preference");
      assert.equal(selection.agent.name, "Ada");
    }
  });

  it("uses the first authorized agent when both values are empty", () => {
    const selection = selectAgent(agents, { argument: "", preference: "" });
    assert.deepEqual(selection, { ok: true, agent: zoe, source: "first" });
  });

  it("does not fall through to the first agent when the requested agent is missing", () => {
    assert.deepEqual(selectAgent(agents, { argument: "Rex" }).reason, "not-found");
    assert.deepEqual(selectAgent(agents, { preference: "Rex" }).reason, "not-found");
    assert.equal(selectAgent(agents, { argument: "Ad" }).ok, false);
  });

  it("reports that nobody is authorized when the list is empty", () => {
    assert.deepEqual(selectAgent([], { argument: "Ada", preference: "Zoe" }), { ok: false, reason: "none" });
  });

  it("does not pick an agent when the name is ambiguous", () => {
    const duplicated = [
      { id: "1", name: "Ada" },
      { id: "2", name: "ada" },
    ];
    assert.deepEqual(selectAgent(duplicated, { argument: "Ada" }), { ok: false, reason: "not-found" });
  });

  it("prefers an exact identifier over another agent's name", () => {
    const mixed = [
      { id: "Ada", name: "Zoe" },
      { id: "2", name: "Ada" },
    ];
    const selection = selectAgent(mixed, { argument: "Ada" });
    assert.equal(selection.ok, true);
    if (selection.ok) assert.equal(selection.agent.id, "Ada");
  });
});
