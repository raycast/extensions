import { describe, expect, it } from "vitest";
import {
  DENON_INPUT_OPTIONS,
  formatInputCommand,
  formatSleepTimerCommand,
  formatSetVolumeCommand,
  parseMuteStatus,
  parsePowerStatus,
  parseSetVolumeInput,
  parseSleepTimerInput,
  parseVolumeStatus,
} from "../src/lib/format";

describe("formatSetVolumeCommand", () => {
  it("formats one-digit volume with a leading zero", () => {
    expect(formatSetVolumeCommand(5, 25)).toBe("MV05");
  });

  it("formats two-digit volume without changing it", () => {
    expect(formatSetVolumeCommand(25, 25)).toBe("MV25");
  });

  it("rejects values below the Denon range", () => {
    expect(() => formatSetVolumeCommand(-1, 25)).toThrow(
      "Volume must be between 0 and 60",
    );
  });

  it("rejects values above the Denon range", () => {
    expect(() => formatSetVolumeCommand(61, 61)).toThrow(
      "Volume must be between 0 and 60",
    );
  });

  it("rejects values above the configured safety maximum", () => {
    expect(() => formatSetVolumeCommand(26, 25)).toThrow(
      "Volume 26 is above your safety maximum of 25",
    );
  });
});

describe("formatInputCommand", () => {
  it("formats supported input commands", () => {
    expect(formatInputCommand("IRADIO")).toBe("SIIRADIO");
    expect(formatInputCommand("AUXD")).toBe("SIAUXD");
  });

  it("keeps RCD-N8-only inputs explicit in the option list", () => {
    expect(DENON_INPUT_OPTIONS).toContainEqual({
      label: "CD",
      value: "CD",
      description: "RCD-N8 only",
    });
  });

  it("excludes untested regional services from the option list", () => {
    expect(
      DENON_INPUT_OPTIONS.some((option) =>
        ["LASTFM", "PANDORA", "SIRIUSXM"].includes(option.value),
      ),
    ).toBe(false);
  });
});

describe("formatSleepTimerCommand", () => {
  it("formats off as the Denon sleep-off command", () => {
    expect(formatSleepTimerCommand("off")).toBe("SLPOFF");
  });

  it("formats timed values as zero-padded Denon sleep commands", () => {
    expect(formatSleepTimerCommand("10")).toBe("SLP010");
    expect(formatSleepTimerCommand("45")).toBe("SLP045");
    expect(formatSleepTimerCommand("120")).toBe("SLP120");
  });
});

describe("parseSleepTimerInput", () => {
  it("parses off case-insensitively", () => {
    expect(parseSleepTimerInput(" OFF ")).toBe("off");
  });

  it("parses whole minutes within the supported range", () => {
    expect(parseSleepTimerInput(" 45 ")).toBe("45");
  });

  it("rejects zero minutes", () => {
    expect(() => parseSleepTimerInput("0")).toThrow(
      "Sleep timer must be off or a whole number from 1 to 120",
    );
  });

  it("rejects values above the supported range", () => {
    expect(() => parseSleepTimerInput("121")).toThrow(
      "Sleep timer must be off or a whole number from 1 to 120",
    );
  });

  it("rejects non-decimal values", () => {
    expect(() => parseSleepTimerInput("1e1")).toThrow(
      "Sleep timer must be off or a whole number from 1 to 120",
    );
  });
});

describe("parseSetVolumeInput", () => {
  it("parses plain decimal whole numbers", () => {
    expect(parseSetVolumeInput(" 05 ")).toBe(5);
  });

  it("rejects scientific notation", () => {
    expect(() => parseSetVolumeInput("1e1")).toThrow(
      "Volume must be a whole number from 0 to 60",
    );
  });

  it("rejects hexadecimal notation", () => {
    expect(() => parseSetVolumeInput("0x10")).toThrow(
      "Volume must be a whole number from 0 to 60",
    );
  });
});

describe("status parsers", () => {
  it("parses power responses", () => {
    expect(parsePowerStatus("PWON\r")).toBe("on");
    expect(parsePowerStatus("PWSTANDBY\r")).toBe("standby");
  });

  it("parses volume responses", () => {
    expect(parseVolumeStatus("MV05\r")).toBe(5);
    expect(parseVolumeStatus("MV45\r")).toBe(45);
  });

  it("parses mute responses", () => {
    expect(parseMuteStatus("MUON\r")).toBe(true);
    expect(parseMuteStatus("MUOFF\r")).toBe(false);
  });
});
