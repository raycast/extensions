import { beforeEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({
  getApplications: vi.fn(),
  getRunningClamshellApplications: vi.fn(),
  open: vi.fn(),
  showToast: vi.fn(),
  hasCommand: vi.fn(),
  runCommand: vi.fn(),
  readState: vi.fn(),
}));

vi.mock("@raycast/api", () => ({
  getApplications: bridge.getApplications,
  open: bridge.open,
  showToast: bridge.showToast,
  Toast: {
    Style: { Success: "success", Failure: "failure", Animated: "animated" },
  },
}));

vi.mock("../src/running-applications", () => ({
  getRunningClamshellApplications: bridge.getRunningClamshellApplications,
  CLAMSHELL_BUNDLE_IDS: [
    "com.rathonyi.clamshell",
    "com.rathonyi.clamshell-setapp",
  ],
}));

vi.mock("../src/clamshell-command", async (original) => ({
  ...(await original<typeof import("../src/clamshell-command")>()),
  hasCommand: bridge.hasCommand,
  runCommand: bridge.runCommand,
  readState: bridge.readState,
}));

import { WEBSITE } from "../src/control";
import arm from "../src/arm";
import disarm from "../src/disarm";
import toggle from "../src/toggle";
import status from "../src/status";

const direct = {
  name: "Clamshell",
  bundleId: "com.rathonyi.clamshell",
  path: "/Applications/Clamshell.app",
};
const setapp = {
  name: "Clamshell",
  bundleId: "com.rathonyi.clamshell-setapp",
  path: "/Applications/Setapp/Clamshell.app",
};
const other = {
  name: "Clamshell",
  bundleId: "com.example.clamshell",
  path: "/Applications/Other Clamshell.app",
};

function lastToast() {
  return bridge.showToast.mock.calls.at(-1)?.[0];
}

function state(value: string) {
  return { state: value, result: { exitCode: 0, line: "" } };
}

beforeEach(() => {
  vi.resetAllMocks();
  bridge.getApplications.mockResolvedValue([other, direct]);
  bridge.getRunningClamshellApplications.mockResolvedValue([]);
  bridge.hasCommand.mockResolvedValue(true);
  bridge.runCommand.mockResolvedValue({ exitCode: 0, line: "armed" });
  bridge.readState.mockResolvedValue(state("disarmed"));
  bridge.open.mockResolvedValue(undefined);
  bridge.showToast.mockResolvedValue({ hide: vi.fn() });
});

describe("arm and disarm through the clamshell command", () => {
  it("arms the installed direct app and reports the result", async () => {
    await arm();
    expect(bridge.runCommand).toHaveBeenCalledExactlyOnceWith(direct.path, [
      "arm",
    ]);
    expect(bridge.open).not.toHaveBeenCalled();
    expect(lastToast()).toMatchObject({
      style: "success",
      title: "Clamshell is armed",
    });
  });

  it("uses the Setapp app's own command when Setapp is installed", async () => {
    bridge.getApplications.mockResolvedValue([setapp]);
    bridge.runCommand.mockResolvedValue({ exitCode: 0, line: "disarmed" });
    await disarm();
    expect(bridge.runCommand).toHaveBeenCalledExactlyOnceWith(setapp.path, [
      "disarm",
    ]);
    expect(lastToast()).toMatchObject({ title: "Clamshell is disarmed" });
  });

  it("shows why Clamshell refused to arm", async () => {
    bridge.runCommand.mockResolvedValue({
      exitCode: 1,
      line: "not armed: trial ended or Clamshell is not activated",
    });
    await arm();
    expect(lastToast()).toMatchObject({
      style: "failure",
      title: "Clamshell did not arm",
      message: "Trial ended or Clamshell is not activated",
    });
  });

  it("does not call a paused session armed", async () => {
    bridge.runCommand.mockResolvedValue({
      exitCode: 0,
      line: "paused: arms when external displays disconnect",
    });
    await arm();
    expect(lastToast()).toMatchObject({ title: "Clamshell is paused" });
  });

  it("reports an unconfirmed disarm as a failure", async () => {
    bridge.runCommand.mockResolvedValue({
      exitCode: 1,
      line: "not disarmed: normal lid sleep is not confirmed yet; run disarm again",
    });
    await disarm();
    expect(lastToast()).toMatchObject({
      style: "failure",
      title: "Clamshell did not disarm",
    });
  });

  it("treats disarm with Clamshell not running as nothing to do", async () => {
    bridge.runCommand.mockResolvedValue({
      exitCode: 3,
      line: "Clamshell is not running",
    });
    await disarm();
    expect(lastToast()).toMatchObject({
      style: "success",
      title: "Clamshell is not running",
    });
  });

  it("reports no answer as a failure", async () => {
    bridge.runCommand.mockResolvedValue({ exitCode: -1, line: "" });
    await arm();
    expect(lastToast()).toMatchObject({
      style: "failure",
      title: "No answer from Clamshell",
    });
  });
});

describe("toggle", () => {
  it.each([
    ["disarmed", "arm"],
    ["not-running", "arm"],
    ["armed", "disarm"],
    ["paused", "disarm"],
    ["restore-pending", "disarm"],
  ])("from %s it runs %s", async (from, verb) => {
    bridge.readState.mockResolvedValue(state(from));
    await toggle();
    expect(bridge.runCommand).toHaveBeenCalledExactlyOnceWith(direct.path, [
      verb,
    ]);
  });

  it("changes nothing when the state is unknown", async () => {
    bridge.readState.mockResolvedValue({
      result: { exitCode: 3, line: "Clamshell did not answer" },
    });
    await toggle();
    expect(bridge.runCommand).not.toHaveBeenCalled();
    expect(lastToast()).toMatchObject({ style: "failure" });
  });
});

describe("status", () => {
  it.each([
    ["armed", "Clamshell is armed"],
    ["paused", "Clamshell is paused"],
    ["disarmed", "Clamshell is disarmed"],
    ["not-running", "Clamshell is not running"],
  ])("shows %s", async (value, title) => {
    bridge.readState.mockResolvedValue(state(value));
    await status();
    expect(bridge.runCommand).not.toHaveBeenCalled();
    expect(lastToast()).toMatchObject({ style: "success", title });
  });

  it("flags a pending restore", async () => {
    bridge.readState.mockResolvedValue(state("restore-pending"));
    await status();
    expect(lastToast()).toMatchObject({ style: "failure" });
  });
});

describe("Clamshell before 2.1, without the command", () => {
  beforeEach(() => bridge.hasCommand.mockResolvedValue(false));

  it.each(["arm", "disarm", "toggle"] as const)(
    "sends the direct %s URL to the exact app",
    async (verb) => {
      await { arm, disarm, toggle }[verb]();
      expect(bridge.open).toHaveBeenCalledExactlyOnceWith(
        `clamshell://${verb}`,
        direct,
      );
      expect(bridge.runCommand).not.toHaveBeenCalled();
      expect(lastToast()).toMatchObject({ title: "Request sent to Clamshell" });
    },
  );

  it("uses the Setapp scheme for the Setapp app", async () => {
    bridge.getApplications.mockResolvedValue([setapp]);
    await arm();
    expect(bridge.open).toHaveBeenCalledExactlyOnceWith(
      "clamshell-setapp://arm",
      setapp,
    );
  });

  it("asks for an update instead of guessing the status", async () => {
    await status();
    expect(bridge.open).not.toHaveBeenCalled();
    expect(lastToast()).toMatchObject({
      style: "failure",
      title: "Status needs a newer Clamshell",
    });
  });

  it("does not claim delivery when the URL cannot be opened", async () => {
    bridge.open.mockRejectedValue(new Error("No handler"));
    await arm();
    expect(lastToast()).toMatchObject({
      style: "failure",
      title: "Could not reach Clamshell",
    });
  });
});

describe("choosing the app", () => {
  it("prefers the running edition over other installed copies", async () => {
    bridge.getApplications.mockResolvedValue([direct, setapp]);
    bridge.getRunningClamshellApplications.mockResolvedValue([setapp]);
    await arm();
    expect(bridge.getApplications).not.toHaveBeenCalled();
    expect(bridge.runCommand).toHaveBeenCalledWith(setapp.path, ["arm"]);
  });

  it("stops when two Clamshell apps are running", async () => {
    bridge.getRunningClamshellApplications.mockResolvedValue([direct, setapp]);
    await arm();
    expect(bridge.runCommand).not.toHaveBeenCalled();
    expect(lastToast()).toMatchObject({
      title: "Two Clamshell apps are running",
    });
  });

  it("asks which one to use when both are installed and none runs", async () => {
    bridge.getApplications.mockResolvedValue([direct, setapp]);
    await arm();
    expect(bridge.runCommand).not.toHaveBeenCalled();
    expect(lastToast()).toMatchObject({
      title: "More than one Clamshell is installed",
    });
  });

  it("counts one path listed twice as one app", async () => {
    bridge.getApplications.mockResolvedValue([direct, { ...direct }]);
    await arm();
    expect(bridge.runCommand).toHaveBeenCalledWith(direct.path, ["arm"]);
  });

  it("changes nothing when running-app detection fails", async () => {
    bridge.getRunningClamshellApplications.mockRejectedValue(new Error("x"));
    await arm();
    expect(bridge.getApplications).not.toHaveBeenCalled();
    expect(bridge.runCommand).not.toHaveBeenCalled();
    expect(lastToast()).toMatchObject({ style: "failure" });
  });

  it("points to the download when Clamshell is not installed, without opening it", async () => {
    bridge.getApplications.mockResolvedValue([other]);
    await arm();
    expect(bridge.runCommand).not.toHaveBeenCalled();
    expect(bridge.open).not.toHaveBeenCalled();
    const toast = lastToast();
    expect(toast).toMatchObject({
      style: "failure",
      title: "Clamshell is not installed",
    });
    await toast.primaryAction.onAction();
    expect(bridge.open).toHaveBeenCalledExactlyOnceWith(WEBSITE);
  });
});
