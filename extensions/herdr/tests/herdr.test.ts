import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  HerdrError,
  focusResource,
  getAggregateSnapshot,
  getSnapshot,
  isMachineCommand,
  resolveHerdrBinary,
  runHerdr,
  sessionPresence,
  targetArgs,
  targetId,
} from "../src/lib/herdr";
import { storage } from "./helpers/raycast-api";

vi.mock("node:fs/promises", () => ({ access: vi.fn() }));
vi.mock("node:child_process", () => ({ execFile: vi.fn() }));
vi.mock("@raycast/api", () => import("./helpers/raycast-api"));

const preferences: { herdrPath?: string; sessionName?: string; machine?: string } = {};
vi.mock("../src/lib/preferences", () => ({
  getHerdrPreferences: () => preferences,
}));

beforeEach(() => {
  preferences.herdrPath = "~/.local/bin/herdr";
  preferences.sessionName = undefined;
  preferences.machine = undefined;
  storage.clear();
  vi.mocked(access).mockReset().mockResolvedValue();
  vi.mocked(execFile).mockReset();
});

describe("resolveHerdrBinary", () => {
  it("expands a leading tilde in the configured binary path", async () => {
    const expected = join(homedir(), ".local", "bin", "herdr");

    await expect(resolveHerdrBinary()).resolves.toBe(expected);
    expect(access).toHaveBeenCalledWith(expected, constants.X_OK);
  });

  it("expands a $HOME prefix in the configured binary path", async () => {
    preferences.herdrPath = "$HOME/.local/bin/herdr";
    const expected = join(homedir(), ".local", "bin", "herdr");

    await expect(resolveHerdrBinary()).resolves.toBe(expected);
    expect(access).toHaveBeenCalledWith(expected, constants.X_OK);
  });
});

function mockExecFileSuccess() {
  // execFile's promisify-compatible callback signature: the callback is the
  // last argument after (file, args, options).
  vi.mocked(execFile).mockImplementation(((...callArgs: unknown[]) => {
    const callback = callArgs.at(-1) as (error: Error | null, stdout: string, stderr: string) => void;
    callback(null, "{}", "");
    return {};
  }) as never);
}

function executedArgs(): unknown {
  return vi.mocked(execFile).mock.calls[0][1];
}

function mockExecFileFailure(stderr: string) {
  vi.mocked(execFile).mockImplementation(((...callArgs: unknown[]) => {
    const callback = callArgs.at(-1) as (error: Error | null, stdout: string, stderr: string) => void;
    callback(Object.assign(new Error("Command failed"), { code: 1 }), "", stderr);
    return {};
  }) as never);
}

describe("runHerdr", () => {
  // Regression: without a --session flag the CLI falls back to an inherited
  // HERDR_SESSION, so a value leaking into the Raycast process environment
  // could silently retarget every command.
  it("selects the configured session with the --session flag", async () => {
    preferences.sessionName = "work";
    mockExecFileSuccess();

    await runHerdr(["pane", "list"]);
    expect(executedArgs()).toEqual(["--session", "work", "pane", "list"]);
  });

  it("names the default session explicitly when no session is configured", async () => {
    preferences.sessionName = undefined;
    mockExecFileSuccess();

    await runHerdr(["pane", "list"]);
    expect(executedArgs()).toEqual(["--session", "default", "pane", "list"]);
  });

  it("omits the session flag when a command opts out with an empty session", async () => {
    preferences.sessionName = "work";
    mockExecFileSuccess();

    await runHerdr(["session", "list", "--json"], { session: "" });
    expect(executedArgs()).toEqual(["session", "list", "--json"]);
  });

  it("targets the Selected Session ahead of the configured session", async () => {
    storage.set("selectedSession", "tmp-b");
    preferences.sessionName = "work";
    mockExecFileSuccess();

    await runHerdr(["pane", "list"]);
    expect(executedArgs()).toEqual(["--session", "tmp-b", "pane", "list"]);
  });

  it("routes commands through a saved machine without a --session flag", async () => {
    preferences.machine = "mbpr";
    preferences.sessionName = "work";
    mockExecFileSuccess();

    await runHerdr(["pane", "list"]);
    expect(executedArgs()).toEqual(["--machine", "mbpr", "pane", "list"]);
  });

  it("keeps local-only management commands off a selected machine", async () => {
    preferences.machine = "mbpr";
    mockExecFileSuccess();

    const failure = await runHerdr(["session", "list", "--json"]).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(HerdrError);
    expect(failure).toMatchObject({ code: "machine_command_unsupported" });
    expect(execFile).not.toHaveBeenCalled();
  });

  it("can explicitly run a local management command while a machine is selected", async () => {
    preferences.machine = "mbpr";
    mockExecFileSuccess();

    await runHerdr(["machine", "list", "--json"], { session: "", local: true });
    expect(executedArgs()).toEqual(["machine", "list", "--json"]);
  });

  it("builds local session args by default and machine args when selected", () => {
    expect(targetArgs("default", false)).toEqual(["--session", "default"]);

    preferences.machine = "mbpr";
    expect(targetArgs("default", false)).toEqual(["--machine", "mbpr"]);
    expect(targetArgs("default", true)).toEqual(["--session", "default"]);
  });

  it("separates machine and local target identities", () => {
    preferences.machine = "mbpr";
    expect(targetId("mbpr")).toBe("machine:mbpr");
    expect(targetId("default")).toBe("machine:mbpr");

    preferences.machine = undefined;
    expect(targetId("mbpr")).toBe("session:mbpr");
    expect(targetId()).toBe("session:default");
  });

  it("reads a machine snapshot without a local session flag", async () => {
    preferences.machine = "mbpr";
    vi.mocked(execFile).mockImplementation(((...callArgs: unknown[]) => {
      const callback = callArgs.at(-1) as (error: Error | null, stdout: string, stderr: string) => void;
      callback(null, JSON.stringify({ result: { snapshot: { workspaces: [], tabs: [], panes: [], agents: [] } } }), "");
      return {};
    }) as never);

    await getSnapshot(undefined, "default");
    expect(executedArgs()).toEqual(["--machine", "mbpr", "api", "snapshot"]);
  });

  it("routes an explicit target even when a different machine is selected", async () => {
    preferences.machine = "mbpr";
    mockExecFileSuccess();

    await runHerdr(["pane", "list"], {
      target: {
        kind: "machine",
        key: "machine:other-id",
        label: "other",
        session: "default",
        machineId: "other-id",
        machineTarget: "other",
      },
    });
    expect(executedArgs()).toEqual(["--machine", "other-id", "pane", "list"]);

    vi.mocked(execFile).mockClear();
    await runHerdr(["pane", "list"], {
      target: { kind: "local", key: "local:work", label: "Local", session: "work" },
    });
    expect(executedArgs()).toEqual(["--session", "work", "pane", "list"]);
  });

  it("aggregates local and enabled saved machines", async () => {
    preferences.machine = undefined;
    const localSnapshot = {
      workspaces: [{ workspace_id: "w1", label: "local", number: 1, focused: true, tab_count: 1, pane_count: 1 }],
      tabs: [],
      panes: [],
      agents: [],
      layouts: [],
      version: "test",
      protocol: 1,
    };
    const remoteSnapshot = {
      workspaces: [{ workspace_id: "w1", label: "remote", number: 1, focused: true, tab_count: 1, pane_count: 1 }],
      tabs: [],
      panes: [],
      agents: [],
      layouts: [],
      version: "test",
      protocol: 1,
    };
    vi.mocked(execFile).mockImplementation(((...callArgs: unknown[]) => {
      const args = callArgs[1] as string[];
      const callback = callArgs.at(-1) as (error: Error | null, stdout: string, stderr: string) => void;
      if (args[0] === "machine" && args[1] === "list") {
        callback(
          null,
          JSON.stringify([
            { id: "mbpr-id", label: "mbpr", target: "mbpr", session: "default", enabled: true },
            { id: "off-id", label: "off", target: "off", session: "default", enabled: false },
          ]),
          "",
        );
      } else if (args[0] === "--machine" && args[1] === "mbpr-id") {
        callback(null, JSON.stringify({ result: { snapshot: remoteSnapshot } }), "");
      } else {
        callback(null, JSON.stringify({ result: { snapshot: localSnapshot } }), "");
      }
      return {};
    }) as never);

    const aggregate = await getAggregateSnapshot();
    expect(aggregate.targets.map((target) => target.label)).toEqual(["Local", "mbpr"]);
    expect(aggregate.workspaces.map((workspace) => workspace.workspace_id)).toEqual([
      "local:default:w1",
      "machine:mbpr-id:w1",
    ]);
    expect(aggregate.errors).toEqual([]);
  });

  it("keeps Local when listing saved machines fails", async () => {
    vi.mocked(execFile).mockImplementation(((...callArgs: unknown[]) => {
      const args = callArgs[1] as string[];
      const callback = callArgs.at(-1) as (error: Error | null, stdout: string, stderr: string) => void;
      if (args[0] === "machine" && args[1] === "list") {
        callback(
          Object.assign(new Error("Command failed"), { code: 1 }),
          "",
          '{"error":{"code":"unknown_command","message":"no such command: machine"}}\n',
        );
      } else {
        callback(null, JSON.stringify({ result: { snapshot: { workspaces: [], tabs: [], panes: [], agents: [] } } }), "");
      }
      return {};
    }) as never);

    const aggregate = await getAggregateSnapshot();
    expect(aggregate.targets.map((target) => target.label)).toEqual(["Local"]);
    expect(aggregate.snapshots).toHaveLength(1);
    expect(aggregate.errors).toHaveLength(1);
    expect(aggregate.errors[0]).toMatchObject({ label: "Saved Machines" });
    expect(aggregate.errors[0].cause).toBeInstanceOf(HerdrError);
    expect(aggregate.errors[0].cause).toMatchObject({ code: "unknown_command" });
  });

  it("preserves successful machines when another machine fails", async () => {
    vi.mocked(execFile).mockImplementation(((...callArgs: unknown[]) => {
      const args = callArgs[1] as string[];
      const callback = callArgs.at(-1) as (error: Error | null, stdout: string, stderr: string) => void;
      if (args[0] === "machine" && args[1] === "list") {
        callback(
          null,
          JSON.stringify([
            { id: "ok-id", label: "mbpr", target: "mbpr", session: "default", enabled: true },
            { id: "down-id", label: "mbph", target: "mbph", session: "default", enabled: true },
          ]),
          "",
        );
      } else if (args[0] === "--machine" && args[1] === "down-id") {
        callback(
          Object.assign(new Error("Command failed"), { code: 1 }),
          "",
          '{"error":{"code":"ssh_failed","message":"connection refused"}}\n',
        );
      } else {
        callback(null, JSON.stringify({ result: { snapshot: { workspaces: [], tabs: [], panes: [], agents: [] } } }), "");
      }
      return {};
    }) as never);

    const aggregate = await getAggregateSnapshot();
    expect(aggregate.targets.map((target) => target.label)).toEqual(["Local", "mbpr", "mbph"]);
    expect(aggregate.snapshots.map(({ target }) => target.label)).toEqual(["Local", "mbpr"]);
    expect(aggregate.errors).toHaveLength(1);
    expect(aggregate.errors[0]).toMatchObject({ target: { label: "mbph" } });
    expect(aggregate.errors[0].cause).toMatchObject({ code: "ssh_failed" });
  });

  it("retains the stopped local session error when every snapshot fails", async () => {
    mockExecFileFailure('{"id":"cli:api:snapshot","error":{"code":"server_not_running","message":"stopped"}}\n');
    storage.set("selectedSession", "tmp-b");

    const aggregate = await getAggregateSnapshot();
    expect(aggregate.snapshots).toHaveLength(0);
    expect(aggregate.errors.length).toBeGreaterThan(0);
    expect(aggregate.errors[0].cause).toBeInstanceOf(HerdrError);
    expect(aggregate.errors[0].cause).toMatchObject({ code: "session_not_running", session: "tmp-b" });
  });

  it("does not report a remote connection failure as a stopped local session", async () => {
    preferences.machine = "mbpr";
    storage.set("selectedSession", "tmp-b");
    mockExecFileFailure('Error: Os { code: 61, kind: ConnectionRefused, message: "Connection refused" }\n');

    const failure = await runHerdr(["api", "snapshot"]).catch((error: unknown) => error);
    expect(failure).toMatchObject({ code: "command_failed" });
    expect((failure as HerdrError).message).not.toContain("session");
  });

  it("allows only commands documented as saved-machine API commands", () => {
    expect(isMachineCommand(["api", "snapshot"])).toBe(true);
    expect(isMachineCommand(["agent", "list"])).toBe(true);
    expect(isMachineCommand(["workspace", "create"])).toBe(true);
    expect(isMachineCommand(["session", "list"])).toBe(false);
    expect(isMachineCommand(["integration", "status"])).toBe(false);
    expect(isMachineCommand(["plugin", "list"])).toBe(true);
    expect(isMachineCommand(["plugin", "link", "/tmp/plugin"])).toBe(false);
    expect(isMachineCommand(["plugin", "unlink", "plugin-id"])).toBe(false);
    expect(isMachineCommand(["plugin", "install", "owner/repo"])).toBe(false);
    expect(isMachineCommand(["agent", "attach", "reviewer"])).toBe(false);
    expect(isMachineCommand(["agent", "explain", "--file", "/tmp/fixture"])).toBe(false);
  });

  // Herdr's read commands never start a server, so a Stopped session surfaces
  // as a refused socket connection. Views and the menu bar key their Stopped
  // state off this code and the session it names.
  it("reports a Stopped session when Herdr refuses the connection", async () => {
    storage.set("selectedSession", "tmp-b");
    mockExecFileFailure('Error: Os { code: 61, kind: ConnectionRefused, message: "Connection refused" }\n');

    const failure = await runHerdr(["api", "snapshot"]).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(HerdrError);
    expect(failure).toMatchObject({ code: "session_not_running", session: "tmp-b" });
    expect((failure as HerdrError).message).toContain("tmp-b");
  });

  // Herdr 0.9 answers a stopped session with its own JSON error envelope on
  // stderr instead of the raw refused-connection text older versions print.
  // Both shapes must read as a Stopped session, or the Stopped view is lost.
  it("reports a Stopped session from Herdr 0.9's server_not_running envelope", async () => {
    storage.set("selectedSession", "tmp-b");
    mockExecFileFailure(
      '{"id":"cli:api:snapshot","error":{"code":"server_not_running","message":"no herdr server is running at /x/tmp-b/herdr.sock; run `herdr session attach tmp-b` to start or attach it"}}\n',
    );

    const failure = await runHerdr(["api", "snapshot"]).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(HerdrError);
    expect(failure).toMatchObject({ code: "session_not_running", session: "tmp-b" });
  });

  // Commands that span sessions carry no session, so the same envelope is an
  // ordinary failure there rather than a Stopped session.
  it("does not call a sessionless command's server_not_running a Stopped session", async () => {
    mockExecFileFailure('{"id":"cli:session:stop","error":{"code":"server_not_running","message":"not running"}}\n');

    const failure = await runHerdr(["session", "stop", "tmp-b", "--json"], { session: "" }).catch(
      (error: unknown) => error,
    );
    expect(failure).toMatchObject({ code: "server_not_running" });
  });

  // A session that does not exist answers NotFound, not ConnectionRefused.
  // Calling that "stopped" offered to start it, and `herdr --session` creates
  // a session it cannot find, so a typo would silently make a new one.
  it("does not call a missing session stopped", async () => {
    storage.set("selectedSession", "typo");
    mockExecFileFailure('Error: Os { code: 2, kind: NotFound, message: "No such file or directory" }\n');

    const failure = await runHerdr(["api", "snapshot"]).catch((error: unknown) => error);
    expect(failure).toMatchObject({ code: "command_failed" });
  });

  // Regression: the stopped check ran before the timeout check and looked at
  // stdout, so a slow `pane read` whose scrollback mentioned a refused
  // connection was reported as a stopped session.
  it("reports a timeout even when partial output mentions a refused connection", async () => {
    storage.set("selectedSession", "tmp-b");
    vi.mocked(execFile).mockImplementation(((...callArgs: unknown[]) => {
      const callback = callArgs.at(-1) as (error: Error | null, stdout: string, stderr: string) => void;
      callback(Object.assign(new Error("timed out"), { killed: true }), "curl: (7) Connection refused\n", "");
      return {};
    }) as never);

    const failure = await runHerdr(["pane", "read", "w1:p1"]).catch((error: unknown) => error);
    expect(failure).toMatchObject({ code: "timeout" });
  });
});

describe("getSnapshot", () => {
  it("reads the snapshot of an explicit session", async () => {
    storage.set("selectedSession", "tmp-b");
    vi.mocked(execFile).mockImplementation(((...callArgs: unknown[]) => {
      const callback = callArgs.at(-1) as (error: Error | null, stdout: string, stderr: string) => void;
      callback(null, JSON.stringify({ result: { snapshot: { workspaces: [], tabs: [], panes: [], agents: [] } } }), "");
      return {};
    }) as never);

    await getSnapshot(undefined, "tmp-a");
    expect(executedArgs()).toEqual(["--session", "tmp-a", "api", "snapshot"]);
  });
});

describe("focusResource", () => {
  function mockCli(reply: (command: string) => string) {
    vi.mocked(execFile).mockImplementation(((...callArgs: unknown[]) => {
      const args = (callArgs[1] as string[]).slice(2);
      const callback = callArgs.at(-1) as (error: Error | null, stdout: string, stderr: string) => void;
      callback(null, reply(args.join(" ")), "");
      return {};
    }) as never);
  }

  function issuedCommands(): string[][] {
    return vi.mocked(execFile).mock.calls.map((call) => (call[1] as string[]).slice(2));
  }

  it("focuses a workspace with a single call", async () => {
    mockCli(() => "{}");

    await focusResource("workspace", "w1");
    expect(issuedCommands()).toEqual([["workspace", "focus", "w1"]]);
  });

  // Regression: `agent focus` moves the server's focus but leaves the attached
  // client drawing the tab it was already on, so the agent stayed off screen.
  it("switches to the agent's tab rather than only focusing the agent", async () => {
    mockCli((command) => {
      if (command.startsWith("agent focus")) {
        return JSON.stringify({ result: { agent: { pane_id: "w1:p2", tab_id: "w1:t1" } } });
      }
      if (command.startsWith("pane get")) {
        return JSON.stringify({ result: { pane: { pane_id: "w1:p2", tab_id: "w1:t1" } } });
      }
      if (command.startsWith("pane layout")) {
        return JSON.stringify({ result: { layout: { focused_pane_id: "w1:p2", panes: [{ pane_id: "w1:p2" }] } } });
      }
      return "{}";
    });

    await focusResource("agent", "billing-fix");

    expect(issuedCommands()).toEqual([
      ["agent", "focus", "billing-fix"],
      ["pane", "get", "w1:p2"],
      ["tab", "focus", "w1:t1"],
      ["pane", "layout", "--pane", "w1:p2"],
    ]);
  });
});

// Herdr 0.9 reports a missing session exactly like a stopped one, and starting
// an absent name creates it. Start is offered only once the session list has
// confirmed the name; loading and a failed listing both read as unknown.
describe("sessionPresence", () => {
  const listed = [{ name: "tmp-a", default: false, running: false, session_dir: "/x", socket_path: "/x/s" }];
  const settled = { data: listed, isLoading: false, error: undefined };

  it("distinguishes a listed session from a missing one, and treats no list as unknown", () => {
    expect(sessionPresence(settled, "tmp-a")).toBe("listed");
    expect(sessionPresence(settled, "tmp-b")).toBe("missing");
    expect(sessionPresence({ data: undefined, isLoading: false }, "tmp-a")).toBe("unknown");
  });

  // Regression: the hook keeps the previous list while a refresh is in flight or
  // after one fails, so a session deleted in the meantime still read as listed
  // and could be started, which creates it anew. Only a settled, successful
  // listing is evidence.
  it("treats a list that is refreshing or failed as unknown even when it names the session", () => {
    expect(sessionPresence({ data: listed, isLoading: true }, "tmp-a")).toBe("unknown");
    expect(sessionPresence({ data: listed, isLoading: false, error: new Error("boom") }, "tmp-a")).toBe("unknown");
    expect(sessionPresence({ data: listed, isLoading: true }, "tmp-b")).toBe("unknown");
  });
});
