import { describe, expect, it } from "vitest";
import { localTarget, machineTarget } from "../src/lib/aggregate";
import { resolvePromptAgent } from "../src/lib/prompt-target";
import type { HerdrMachine } from "../src/lib/types";

const local = localTarget("default");
const remote = machineTarget({
  id: "mbpr-id",
  label: "mbpr",
  target: "mbpr",
  session: "default",
  enabled: true,
} satisfies HerdrMachine);
const agents = [
  { pane_id: "local:default:w1:p1", rawId: "w1:p1", target: local },
  { pane_id: "machine:mbpr-id:w1:p1", rawId: "w1:p1", target: remote },
];

describe("resolvePromptAgent", () => {
  it("matches raw pane ids without crossing a target boundary", () => {
    expect(resolvePromptAgent(agents, { paneId: "w1:p1", targetKey: "machine:mbpr-id" })).toBe(agents[1]);
    expect(resolvePromptAgent(agents, { paneId: "w1:p1", targetKey: "local:default" })).toBe(agents[0]);
  });

  it("matches aggregate pane ids", () => {
    expect(resolvePromptAgent(agents, { paneId: "machine:mbpr-id:w1:p1" })).toBe(agents[1]);
  });

  it("honors a target-only launch context", () => {
    expect(resolvePromptAgent(agents, { targetKey: "machine:mbpr-id" })).toBe(agents[1]);
  });

  it("does not fall back to another machine when an explicit target is unavailable", () => {
    expect(resolvePromptAgent(agents, { paneId: "missing", targetKey: "machine:mbpr-id" })).toBeUndefined();
    expect(resolvePromptAgent(agents, { targetKey: "machine:unknown" })).toBeUndefined();
  });

  it("uses the first agent only when the command has no launch context", () => {
    expect(resolvePromptAgent(agents)).toBe(agents[0]);
    expect(resolvePromptAgent(agents, {})).toBe(agents[0]);
  });
});