import { beforeEach, expect, it, vi } from "vitest";
import { sendControl, sendVolumeSteps } from "../src/lib/control";
import { sendCommand, sendCommands } from "../src/lib/denon";

vi.mock("../src/lib/denon", () => ({
  sendCommand: vi.fn(),
  sendCommands: vi.fn(),
}));
const prefs = {
  host: "receiver.local",
  port: 23,
  timeoutMs: 1500,
  maxSetVolume: 25,
};
beforeEach(() => {
  vi.clearAllMocks();
});

it.each(["MV25", "MV40", "invalid"])(
  "blocks volume up at %s",
  async (reply) => {
    vi.mocked(sendCommands).mockResolvedValueOnce([reply]);
    await expect(sendControl(prefs, "MVUP")).rejects.toThrow();
    expect(sendCommand).not.toHaveBeenCalled();
  },
);
it("sends an absolute level for a safe increase", async () => {
  vi.mocked(sendCommands).mockResolvedValueOnce(["MV24"]);
  await sendControl(prefs, "MVUP");
  expect(sendCommand).toHaveBeenCalledWith(prefs, "MV25");
});
it("always allows a relative decrease without a status read", async () => {
  await sendControl(prefs, "MVDOWN");
  expect(sendCommands).not.toHaveBeenCalled();
  expect(sendCommand).toHaveBeenCalledWith(prefs, "MVDOWN");
});

it.each([
  ["MV23", 5, "MV25"],
  ["MV03", -7, "MV00"],
  ["MV32", -3, "MV29"],
] as const)("batches steps from %s safely", async (reply, steps, target) => {
  vi.mocked(sendCommands).mockResolvedValueOnce([reply]);
  await sendVolumeSteps(prefs, steps);
  expect(sendCommand).toHaveBeenCalledExactlyOnceWith(prefs, target);
});

it.each([
  "PWON",
  "PWSTANDBY",
  "MUON",
  "MUOFF",
  "MVDOWN",
  "SICD",
  "SISERVER",
] as const)("dispatches menu control %s once", async (command) => {
  await sendControl(prefs, command);
  expect(sendCommand).toHaveBeenCalledExactlyOnceWith(prefs, command);
});
