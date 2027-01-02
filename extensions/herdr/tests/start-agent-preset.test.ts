import { describe, expect, it } from "vitest";
import { mergeStartAgentPresets, normalizeStartAgentPreset } from "../src/lib/start-agent-preset";

describe("normalizeStartAgentPreset", () => {
  it("keeps supported preset fields", () => {
    expect(
      normalizeStartAgentPreset({
        kind: "codex",
        name: "review",
        destination: "new-workspace",
        cwd: "/project",
        arguments: "--model fast",
        prompt: "Review the changes",
        focusAfter: false,
        environment: "TOKEN=secret",
      }),
    ).toEqual({
      kind: "codex",
      name: "review",
      destination: "new-workspace",
      cwd: "/project",
      arguments: "--model fast",
      prompt: "Review the changes",
      focusAfter: false,
    });
  });

  it("discards unsupported values", () => {
    expect(
      normalizeStartAgentPreset({
        kind: "unknown",
        destination: "window:1",
        cwd: 42,
        focusAfter: "yes",
      }),
    ).toEqual({});
  });

  it("round-trips target identity for a machine-targeted quicklink", () => {
    const target = {
      kind: "machine",
      key: "machine:mbpr-id",
      label: "mbpr",
      session: "default",
      machineId: "mbpr-id",
      machineTarget: "mbpr",
    };
    expect(
      normalizeStartAgentPreset({
        kind: "codex",
        destination: "pane:w1:p2",
        target,
      }),
    ).toEqual({ kind: "codex", destination: "pane:w1:p2", target });
  });

  it("discards malformed target identity instead of guessing a destination", () => {
    expect(normalizeStartAgentPreset({ target: { kind: "machine", label: "mbpr" } })).toEqual({});
  });
});

describe("mergeStartAgentPresets", () => {
  it("lets supplied command arguments override quicklink context", () => {
    expect(
      mergeStartAgentPresets(
        { kind: "claude", destination: "new-workspace", prompt: "From quicklink" },
        { kind: "codex", destination: "", prompt: "From search" },
      ),
    ).toEqual({ kind: "codex", destination: "new-workspace", prompt: "From search" });
  });
});
