import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { ReactTestInstance } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Action, Cache, defaultPreferences, mocks, Widget } from "../../test/raycast-api";
import { showFailureToast } from "../../test/raycast-utils";
import { flush, render } from "../../test/render";
import auditFixture from "../mise/fixtures/audit.json";
import outdatedFixture from "../mise/fixtures/outdated.json";
import * as exec from "../mise/exec";
import { MiseExitError } from "../mise/exec";
import * as locate from "../mise/locate";
import { upgrade } from "../mise/operations";
import { FRESH_MS } from "../mise/updates";
import * as version from "../mise/version";
import { runOperation } from "../ui/runOperation";
import { runInTerminal } from "../ui/runInTerminal";
import { runForAI } from "../ai/tools";
import { DEADLINE_MS, loadUpdates } from "../ui/useUpdates";
import ToolUpdates from "./tool-updates";

const NONE = { vulnerabilities: [], unchecked: [] };
const HANG = Symbol("a mise that never answers");
const location = { path: "/bin/sh", env: { PATH: "/bin", MISE_YES: "1", NO_COLOR: "1" } } as const;
const uncheckedStderr = readFileSync(join(__dirname, "../mise/fixtures/outdated-unchecked-stderr.txt"), "utf8");

// Answers `mise outdated` and `mise audit`: with JSON, an Error to fail with, or HANG.
function stubMise(outdated: unknown, audit: unknown = NONE, stderr = "") {
  const miseJson = vi.spyOn(exec, "miseJson").mockClear();
  return miseJson.mockImplementation((mise, args, parse) => {
    const reply = args[0] === "audit" ? audit : outdated;
    if (reply === HANG) {
      return new Promise((_, reject) => {
        mise.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      });
    }
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(parse(reply, stderr));
  });
}

// Everything stubMise answers settles before the next macrotask.
async function openCard() {
  const renderer = await render(<ToolUpdates />);
  await flush(() => new Promise((resolve) => setImmediate(resolve)));
  return renderer;
}

const card = (root: ReactTestInstance) => root.findByType(Widget.Stats);
const stats = (root: ReactTestInstance) => root.findAllByType(Widget.Stats.Item).map((n) => n.props);
const counts = (root: ReactTestInstance) => stats(root).map(({ title, value }) => [title, value]);
const emptyState = (root: ReactTestInstance) => root.findByType(Widget.EmptyState).props;
async function actions(root: ReactTestInstance) {
  const panel = await render(card(root).props.actions);
  return panel.root.findAll((n) => ([Action, Action.Open, Action.OpenInBrowser] as unknown[]).includes(n.type));
}
const titles = async (root: ReactTestInstance) => (await actions(root)).map((n) => n.props.title);
async function press(root: ReactTestInstance, title: string) {
  const action = (await actions(root)).find((n) => n.props.title === title);
  await flush(() => action?.props.onAction());
}

function expectNoInterruptions() {
  for (const call of [mocks.showToast, mocks.showHUD, mocks.confirmAlert, mocks.launchCommand]) {
    expect(call).not.toHaveBeenCalled();
  }
  expect(mocks.openExtensionPreferences).not.toHaveBeenCalled();
  expect(showFailureToast).not.toHaveBeenCalled();
}

beforeEach(() => {
  new Cache({ namespace: "updates" }).clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(version, "readVersion").mockResolvedValue({ version: "2026.12.19" });
});
afterEach(() => vi.useRealTimers());

describe("Tool Updates counts", () => {
  it("shows the vulnerable, outdated and unchecked tools, without any toast or launch of its own", async () => {
    stubMise(outdatedFixture, auditFixture, uncheckedStderr);
    const { root } = await openCard();
    expect(card(root).props.isLoading).toBe(false);
    expect(counts(root)).toEqual([
      ["Vulnerable", "2"],
      ["Outdated", "4"],
      ["Couldn't Check", "2"],
    ]);
    const ids = stats(root).map((stat) => stat.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids.every(Boolean)).toBe(true);
    expectNoInterruptions();
  });

  it("says every tool is up to date when there is nothing to count", async () => {
    stubMise({});
    const { root } = await openCard();
    expect(card(root).props.isLoading).toBe(false);
    expect(stats(root)).toEqual([]);
    expect(emptyState(root).title).toBe("All tools up to date");
    expect(await titles(root)).toEqual(["Open Outdated Tools", "Refresh"]);
  });

  it("uses the menu bar's preferences for both checks", async () => {
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, upgradeBump: true, includeInactive: true });
    const miseJson = stubMise({});
    await openCard();
    const args = miseJson.mock.calls.map((call) => call[1]);
    expect(args).toContainEqual(["outdated", "--global", "--bump"]);
    expect(args).toContainEqual(["audit", "--inactive"]);
  });

  it("leaves the audit out on mise before 2026.11.12", async () => {
    vi.mocked(version.readVersion).mockResolvedValue({ version: "2026.11.11" });
    const miseJson = stubMise(outdatedFixture);
    const { root } = await openCard();
    expect(counts(root)).toEqual([["Outdated", "4"]]);
    expect(miseJson).toHaveBeenCalledOnce();
  });
});

describe("Tool Updates request rate", () => {
  it("reuses the last result without running mise, not even for its version, until it is an hour old", async () => {
    const miseJson = stubMise(outdatedFixture, auditFixture);
    await openCard();
    expect(miseJson).toHaveBeenCalledTimes(2);
    expect(version.readVersion).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + FRESH_MS - 1);
    const reopened = await openCard();
    expect(reopened.root.findByType(Widget.Stats).props.isLoading).toBe(false);
    expect(counts(reopened.root)).toEqual([
      ["Vulnerable", "2"],
      ["Outdated", "4"],
    ]);
    expect(miseJson).toHaveBeenCalledTimes(2);
    expect(version.readVersion).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 1);
    stubMise({}, auditFixture);
    const later = await openCard();
    expect(counts(later.root)).toEqual([
      ["Vulnerable", "2"],
      ["Outdated", "0"],
    ]);
  });

  it("runs mise again for other preferences", async () => {
    stubMise(outdatedFixture);
    await openCard();
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, upgradeBump: true });
    const miseJson = stubMise({});
    await openCard();
    expect(miseJson).toHaveBeenCalled();
  });

  it("Refresh runs mise however new the result is", async () => {
    stubMise(outdatedFixture, auditFixture);
    const { root } = await openCard();
    const miseJson = stubMise({}, NONE);
    await press(root, "Refresh");
    expect(miseJson).toHaveBeenCalledTimes(2);
    expect(stats(root)).toEqual([]);
    expect(card(root).props.isLoading).toBe(false);
  });

  it("waits five minutes before retrying a failure, and retries only the check that failed", async () => {
    stubMise(outdatedFixture, new Error("offline"));
    await openCard();
    const miseJson = stubMise(outdatedFixture, auditFixture);
    const soon = await openCard();
    expect(miseJson).not.toHaveBeenCalled();
    expect(counts(soon.root)).toContainEqual(["Vulnerable", "?"]);

    vi.setSystemTime(Date.now() + 5 * 60_000);
    const later = await openCard();
    expect(miseJson.mock.calls.map((call) => call[1][0])).toEqual(["audit"]);
    expect(counts(later.root)).toContainEqual(["Vulnerable", "2"]);
  });

  it("doesn't start over at every open when Raycast is closed before a check ends", async () => {
    stubMise(outdatedFixture, auditFixture);
    await openCard();
    vi.setSystemTime(Date.now() + FRESH_MS);
    stubMise(HANG, HANG);
    const closed = await openCard();
    expect(card(closed.root).props.isLoading).toBe(true);
    await flush(() => closed.unmount());

    const miseJson = stubMise({});
    const { root } = await openCard();
    expect(miseJson).not.toHaveBeenCalled();
    expect(stats(root).map(({ value, isStale, tooltip }) => [value, isStale, tooltip])).toEqual([
      ["2", true, "Last checked 1 hour ago"],
      ["4", true, "Last checked 1 hour ago"],
    ]);
  });

  it("keeps the vulnerable count when Raycast is closed while mise reports its version", async () => {
    stubMise(outdatedFixture, auditFixture);
    await openCard();
    vi.setSystemTime(Date.now() + FRESH_MS);
    vi.mocked(version.readVersion).mockResolvedValueOnce(undefined);
    stubMise(HANG, HANG);
    const closed = await openCard();
    await flush(() => closed.unmount());
    expect(counts((await openCard()).root)).toContainEqual(["Vulnerable", "2"]);
  });

  it.each([
    ["an operation", () => runOperation(location, upgrade("gh"))],
    ["a Raycast AI tool", () => runForAI(location, upgrade("gh"))],
    ["a command sent to the terminal", () => runInTerminal("mise upgrade gh")],
  ])("checks again after %s", async (_, change) => {
    stubMise(outdatedFixture, auditFixture);
    await openCard();
    vi.spyOn(exec, "runMise").mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    await change();

    vi.setSystemTime(Date.now() + 1);
    const miseJson = stubMise({});
    const { root } = await openCard();
    expect(miseJson).toHaveBeenCalled();
    expect(emptyState(root).title).toBe("All tools up to date");
    expect(stats(root)).toEqual([]);
  });
});

describe("Tool Updates failures", () => {
  it("keeps the last counts, marked with their age, when a refresh fails", async () => {
    stubMise(outdatedFixture, auditFixture);
    const { root } = await openCard();
    vi.setSystemTime(Date.now() + 20 * 60_000);
    stubMise(outdatedFixture, new Error("offline"));
    await press(root, "Refresh");
    expect(stats(root)).toEqual([
      {
        id: "vulnerable",
        title: "Vulnerable",
        value: "2",
        isStale: true,
        tooltip: "Last checked 20 minutes ago. Couldn't refresh: offline",
      },
      { id: "outdated", title: "Outdated", value: "4", isStale: false, tooltip: undefined },
    ]);
    expectNoInterruptions();
  });

  it("explains a failure on the empty card, with Refresh to retry", async () => {
    stubMise(new Error("GitHub rate limit exceeded"), new Error("offline"));
    const { root } = await openCard();
    expect(card(root).props.isLoading).toBe(false);
    expect(stats(root)).toEqual([]);
    expect(emptyState(root)).toEqual({
      title: "Couldn't check outdated tools",
      subtitle: "GitHub rate limit exceeded",
    });
    expect(await titles(root)).toEqual(["Open Outdated Tools", "Refresh"]);
    expectNoInterruptions();

    stubMise({});
    await press(root, "Refresh");
    expect(emptyState(root).title).toBe("All tools up to date");
  });

  it("names the config syntax mise 2026.12 removed and links to the file, also from the stored result", async () => {
    const stderr = readFileSync(join(__dirname, "../mise/fixtures/config-env-mise-stderr.txt"), "utf8");
    stubMise(new MiseExitError(["outdated"], 1, stderr), new MiseExitError(["audit"], 1, stderr));
    const { root } = await openCard();
    expect(emptyState(root)).toEqual({
      title: "mise config uses removed syntax",
      subtitle: "~/.config/mise/config.toml: replace env.mise.* with env._.*",
    });
    expect(await titles(root)).toEqual([
      "Open Outdated Tools",
      "Open Config File",
      "Open Config Documentation",
      "Refresh",
    ]);
    const file = (await actions(root)).find((n) => n.props.title === "Open Config File");
    expect(file?.props.target).toBe(join(homedir(), ".config/mise/config.toml"));
  });

  it("names the problem in a config mise can't parse", async () => {
    const stderr = readFileSync(join(__dirname, "../mise/fixtures/config-unclosed-table-stderr.txt"), "utf8");
    stubMise(new MiseExitError(["outdated"], 1, stderr), new MiseExitError(["audit"], 1, stderr));
    const { root } = await openCard();
    expect(emptyState(root)).toEqual({
      title: "Couldn't check outdated tools",
      subtitle: "Invalid TOML in config file",
    });
  });

  it("finishes when mise hangs, keeping the check that did answer", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    stubMise(outdatedFixture, HANG);
    const { root } = await openCard();
    await flush(() => vi.advanceTimersByTimeAsync(DEADLINE_MS - 1));
    expect(card(root).props.isLoading).toBe(true);
    await flush(() => vi.advanceTimersByTimeAsync(1));
    expect(card(root).props.isLoading).toBe(false);
    expect(stats(root)).toEqual([
      expect.objectContaining({ title: "Outdated", value: "4", isStale: false }),
      expect.objectContaining({
        title: "Vulnerable",
        value: "?",
        tooltip: "Couldn't check: Timed out after 25 seconds",
      }),
    ]);
  });

  it("finishes when looking for mise hangs", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.spyOn(locate, "resolveMise").mockReturnValue(new Promise(() => {}));
    const { root } = await openCard();
    await flush(() => vi.advanceTimersByTimeAsync(DEADLINE_MS));
    expect(card(root).props.isLoading).toBe(false);
    expect(emptyState(root)).toEqual({
      title: "Couldn't check outdated tools",
      subtitle: "Timed out after 25 seconds",
    });
  });

  it("leaves Raycast room to start the widget within the 30 seconds it allows", () => {
    expect(DEADLINE_MS).toBeLessThanOrEqual(25_000);
  });

  it("offers the extension preferences when mise is not found", async () => {
    mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, misePath: "/nonexistent/mise" });
    const { root } = await openCard();
    expect(card(root).props.isLoading).toBe(false);
    expect(emptyState(root)).toEqual({
      title: "mise not found",
      subtitle: "Set Mise Path in the extension preferences",
    });
    expect(await titles(root)).toEqual(["Open Extension Preferences", "Refresh"]);
    expectNoInterruptions();
    await press(root, "Open Extension Preferences");
    expect(mocks.openExtensionPreferences).toHaveBeenCalledOnce();
  });
});

describe("Tool Updates actions", () => {
  it("opens Show Outdated Tools first, and hands Upgrade All to it", async () => {
    stubMise(outdatedFixture);
    const { root } = await openCard();
    expect(await titles(root)).toEqual(["Open Outdated Tools", "Refresh", "Upgrade All"]);
    await press(root, "Open Outdated Tools");
    expect(mocks.launchCommand).toHaveBeenLastCalledWith({
      name: "show-outdated",
      type: "userInitiated",
      context: undefined,
    });
    await press(root, "Upgrade All");
    expect(mocks.launchCommand).toHaveBeenLastCalledWith({
      name: "show-outdated",
      type: "userInitiated",
      context: { upgrade: "all" },
    });
  });

  it("shows a failure toast when Show Outdated Tools is disabled", async () => {
    stubMise({});
    const error = new Error("Command is disabled");
    mocks.launchCommand.mockRejectedValueOnce(error);
    const { root } = await openCard();
    await press(root, "Open Outdated Tools");
    expect(showFailureToast).toHaveBeenCalledWith(error, { title: "Could not open Show Outdated Tools" });
  });
});

describe("loadUpdates", () => {
  it("kills the mise processes still running at the deadline", async () => {
    vi.useRealTimers();
    const dir = mkdtempSync(join(tmpdir(), "mise-hang-"));
    try {
      const mise = join(dir, "mise");
      writeFileSync(mise, `#!/bin/sh\necho $$ > "${dir}/$1.pid"\nexec sleep 60\n`, { mode: 0o755 });
      mocks.getPreferenceValues.mockReturnValue({ ...defaultPreferences, misePath: mise });
      const startedAt = Date.now();
      const loaded = await loadUpdates(false, new AbortController().signal, 2000);
      expect(Date.now() - startedAt).toBeLessThan(5000);
      expect(loaded).toMatchObject({
        updates: { outdated: { failure: { message: "Timed out after 2 seconds" } }, vulnerable: { failure: {} } },
      });
      for (const command of ["outdated", "audit"]) {
        expect(existsSync(join(dir, `${command}.pid`)), command).toBe(true);
        const pid = Number(readFileSync(join(dir, `${command}.pid`), "utf8"));
        await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(/ESRCH/));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
