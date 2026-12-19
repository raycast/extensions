import { describe, expect, it, vi } from "vitest";

import { detectBattery, getBatteryData, hasBattery } from "../Power/PowerUtils";
import { execf } from "../lib/exec";

vi.mock("../lib/exec", () => ({
  execf: vi.fn(),
}));

const SMART_BATTERY_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><array><dict>
<key>CycleCount</key><integer>120</integer>
<key>IsCharging</key><false/>
<key>TimeRemaining</key><integer>200</integer>
</dict></array></plist>`;

describe("detectBattery", () => {
  it("reports no battery only when ioreg succeeds with no output", async () => {
    vi.mocked(execf).mockResolvedValue("");
    expect(await detectBattery()).toBe(false);
  });

  it("lets a failed probe reach the caller", async () => {
    vi.mocked(execf).mockRejectedValue(new Error("ioreg timed out"));
    await expect(detectBattery(2000)).rejects.toThrow("ioreg timed out");
    expect(vi.mocked(execf)).toHaveBeenCalledWith("/usr/sbin/ioreg", ["-arn", "AppleSmartBattery"], {
      timeoutMs: 2000,
    });
  });
});

describe("hasBattery", () => {
  it("treats a failed probe as no battery", async () => {
    vi.mocked(execf).mockRejectedValue(new Error("ioreg failed"));
    expect(await hasBattery()).toBe(false);
  });
});

describe("getBatteryData", () => {
  it("runs every command with the given timeout", async () => {
    vi.mocked(execf).mockImplementation(async (file) => {
      if (file === "/usr/sbin/ioreg") return SMART_BATTERY_PLIST;
      if (file === "/usr/bin/pmset") return "Now drawing from 'Battery Power'\n -InternalBattery-0\t81%; discharging";
      return "Condition: Normal";
    });

    const battery = await getBatteryData(2000);

    expect(battery).toMatchObject({ batteryLevel: "81", condition: "Normal", cycleCount: "120" });
    const timeouts = vi.mocked(execf).mock.calls.map(([, , options]) => options?.timeoutMs);
    expect(timeouts).toEqual([2000, 2000, 2000]);
  });
});
