import { describe, expect, it } from "vitest";
import {
  aggregateAgentLocation,
  aggregateErrorLabel,
  aggregateMatchesSession,
  aggregateSnapshots,
  findTarget,
  localTarget,
  machineTarget,
  rawAgentLocation,
  sameTarget,
} from "../src/lib/aggregate";
import type { HerdrMachine, HerdrSnapshot } from "../src/lib/types";

function snapshot(overrides: Partial<HerdrSnapshot> = {}): HerdrSnapshot {
  return {
    version: "0.9.5",
    protocol: 1,
    workspaces: [],
    tabs: [],
    panes: [],
    agents: [],
    layouts: [],
    ...overrides,
  };
}

const machine: HerdrMachine = {
  id: "machine-id",
  label: "mbpr",
  target: "mbpr",
  session: "default",
  enabled: true,
};

describe("aggregateSnapshots", () => {
  it("keeps identical server-local ids from colliding across machines", () => {
    const local = localTarget("default");
    const remote = machineTarget(machine);
    const aggregate = aggregateSnapshots([
      {
        target: local,
        snapshot: snapshot({
          workspaces: [
            {
              workspace_id: "w1",
              label: "local work",
              number: 1,
              focused: true,
              tab_count: 1,
              pane_count: 1,
            },
          ],
          tabs: [
            {
              tab_id: "w1:t1",
              workspace_id: "w1",
              label: "Tab 1",
              number: 1,
              focused: true,
              pane_count: 1,
            },
          ],
          panes: [
            {
              pane_id: "w1:p1",
              tab_id: "w1:t1",
              workspace_id: "w1",
              terminal_id: "term-local",
              focused: true,
            },
          ],
        }),
      },
      {
        target: remote,
        snapshot: snapshot({
          workspaces: [
            {
              workspace_id: "w1",
              label: "remote work",
              number: 1,
              focused: true,
              tab_count: 1,
              pane_count: 1,
            },
          ],
          tabs: [
            {
              tab_id: "w1:t1",
              workspace_id: "w1",
              label: "Tab 1",
              number: 1,
              focused: true,
              pane_count: 1,
            },
          ],
          panes: [
            {
              pane_id: "w1:p1",
              tab_id: "w1:t1",
              workspace_id: "w1",
              terminal_id: "term-remote",
              focused: true,
            },
          ],
        }),
      },
    ]);

    expect(aggregate.workspaces.map((workspace) => workspace.workspace_id)).toEqual([
      "local:default:w1",
      "machine:machine-id:w1",
    ]);
    expect(aggregate.workspaces.map((workspace) => workspace.target.label)).toEqual(["Local", "mbpr"]);
    expect(aggregate.panes.map((pane) => pane.pane_id)).toEqual(["local:default:w1:p1", "machine:machine-id:w1:p1"]);
    expect(aggregate.panes.map((pane) => pane.workspace_id)).toEqual(["local:default:w1", "machine:machine-id:w1"]);
    expect(aggregate.tabs.map((tab) => tab.tab_id)).toEqual(["local:default:w1:t1", "machine:machine-id:w1:t1"]);
  });

  it("preserves local and machine targets for routing", () => {
    const local = localTarget("default");
    const remote = machineTarget(machine);

    expect(local).toMatchObject({ kind: "local", key: "local:default", label: "Local", session: "default" });
    expect(remote).toMatchObject({
      kind: "machine",
      key: "machine:machine-id",
      label: "mbpr",
      machineId: "machine-id",
      machineTarget: "mbpr",
      session: "default",
    });
  });

  it("resolves a stored machine target against currently available targets", () => {
    const remote = machineTarget(machine);
    expect(findTarget([localTarget("default"), remote], { ...remote, key: "machine:old-id" })).toBe(remote);
    expect(findTarget([localTarget("default")], remote)).toBeUndefined();
  });

  it("does not confuse two saved profiles for the same SSH host with different sessions", () => {
    const first = machineTarget({ ...machine, id: "first-id", session: "work" });
    const second = machineTarget({ ...machine, id: "second-id", session: "personal" });
    expect(sameTarget(first, second)).toBe(false);
    expect(findTarget([first, second], second)).toBe(second);
    // A recreated/legacy profile with the same label and SSH target but a
    // different id must not capture the old profile's raw resource IDs.
    expect(sameTarget(first, { ...first, machineId: "recreated-id" })).toBe(false);
    expect(sameTarget(first, { ...first, label: "renamed", machineTarget: "other-host" })).toBe(true);
  });

  it("rejects a cached aggregate from a different local session", () => {
    const aggregate = aggregateSnapshots([{ target: localTarget("tmp-a"), snapshot: snapshot() }]);
    expect(aggregateMatchesSession(aggregate, "tmp-a")).toBe(true);
    expect(aggregateMatchesSession(aggregate, "tmp-b")).toBe(false);
    expect(aggregateMatchesSession(undefined, "tmp-a")).toBe(false);
  });

  it("resolves an aggregate agent location from aggregate workspace and tab ids", () => {
    const agent = {
      pane_id: "machine:machine-id:w1:p2",
      workspace_id: "machine:machine-id:w1",
      tab_id: "machine:machine-id:w1:t1",
      foreground_cwd: "/srv/project",
    };
    expect(
      aggregateAgentLocation(
        agent,
        [{ workspace_id: "machine:machine-id:w1", label: "remote work" }],
        [{ tab_id: "machine:machine-id:w1:t1", label: "editor" }],
      ),
    ).toBe("remote work › editor");
  });

  it("resolves a menu-bar agent against its raw per-target snapshot", () => {
    const agent = {
      pane_id: "machine:machine-id:w1:p2",
      workspace_id: "machine:machine-id:w1",
      tab_id: "machine:machine-id:w1:t1",
      rawWorkspaceId: "w1",
      rawTabId: "w1:t1",
      foreground_cwd: "/srv/project",
    };
    expect(
      rawAgentLocation(
        agent,
        [{ workspace_id: "w1", label: "remote work" }],
        [{ tab_id: "w1:t1", label: "editor" }],
      ),
    ).toBe("remote work › editor");
  });

  it("labels a machine-list failure as Saved Machines rather than Local", () => {
    const local = localTarget("default");
    expect(aggregateErrorLabel({ target: local, label: "Saved Machines" })).toBe("Saved Machines");
    expect(aggregateErrorLabel({ target: local })).toBe("Local");
  });
});
