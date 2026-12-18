import { describe, expect, it } from "vitest";
import {
  encodeControlChange,
  encodeProgramChange,
  encodeTransport,
  noteOffBytes,
  noteOnBytes,
  parseHex,
} from "./encoding";
import type { TransportProfile } from "./model";

describe("encodeProgramChange", () => {
  it("subtracts programBase 1 so the hardware's first program maps to data byte 0", () => {
    expect(encodeProgramChange({ program: 1, channel: 1, programBase: 1, bankSelect: "none" })).toEqual([[0xc0, 0]]);
  });

  it("subtracts programBase 1 for the highest program the standard allows", () => {
    expect(encodeProgramChange({ program: 128, channel: 1, programBase: 1, bankSelect: "none" })).toEqual([
      [0xc0, 127],
    ]);
  });

  it("leaves the program unchanged with programBase 0", () => {
    expect(encodeProgramChange({ program: 0, channel: 1, programBase: 0, bankSelect: "none" })).toEqual([[0xc0, 0]]);
  });

  it("leaves the top program unchanged with programBase 0", () => {
    expect(encodeProgramChange({ program: 127, channel: 1, programBase: 0, bankSelect: "none" })).toEqual([
      [0xc0, 127],
    ]);
  });

  it.each([
    ["channel 1", 1, 0xc0],
    ["channel 16", 16, 0xcf],
  ])("maps %s to the status nibble", (_, channel, status) => {
    expect(encodeProgramChange({ program: 0, channel, programBase: 0, bankSelect: "none" })).toEqual([[status, 0]]);
  });

  it.each([
    ["a program below programBase", { program: 0, channel: 1, programBase: 1 as const, bankSelect: "none" as const }],
    [
      "a program above 127 after subtracting base",
      { program: 129, channel: 1, programBase: 1 as const, bankSelect: "none" as const },
    ],
    ["a channel below 1", { program: 0, channel: 0, programBase: 0 as const, bankSelect: "none" as const }],
    ["a channel above 16", { program: 0, channel: 17, programBase: 0 as const, bankSelect: "none" as const }],
  ])("rejects %s", (_, input) => {
    expect(() => encodeProgramChange(input)).toThrow();
  });
});

describe("encodeProgramChange with bank select", () => {
  it("emits a single CC0 message before the Program Change", () => {
    expect(encodeProgramChange({ program: 5, channel: 1, programBase: 1, bankSelect: "cc0", bank: 3 })).toEqual([
      [0xb0, 0, 3],
      [0xc0, 4],
    ]);
  });

  it("emits a single CC32 message before the Program Change", () => {
    expect(encodeProgramChange({ program: 5, channel: 1, programBase: 1, bankSelect: "cc32", bank: 3 })).toEqual([
      [0xb0, 32, 3],
      [0xc0, 4],
    ]);
  });

  it("splits a 14-bit bank into CC0 MSB and CC32 LSB before the Program Change", () => {
    // 1000 = 0b0000111_1101000 -> MSB 7, LSB 104
    expect(encodeProgramChange({ program: 5, channel: 1, programBase: 1, bankSelect: "both", bank: 1000 })).toEqual([
      [0xb0, 0, 7],
      [0xb0, 32, 104],
      [0xc0, 4],
    ]);
  });

  it("splits the maximum 14-bit bank value", () => {
    // 16383 = 0b1111111_1111111 -> MSB 127, LSB 127
    expect(encodeProgramChange({ program: 5, channel: 1, programBase: 1, bankSelect: "both", bank: 16383 })).toEqual([
      [0xb0, 0, 127],
      [0xb0, 32, 127],
      [0xc0, 4],
    ]);
  });

  it("uses the device's channel for the bank select messages", () => {
    expect(encodeProgramChange({ program: 1, channel: 16, programBase: 1, bankSelect: "cc0", bank: 1 })).toEqual([
      [0xbf, 0, 1],
      [0xcf, 0],
    ]);
  });

  it.each([
    ["cc0 bank above 127", { bankSelect: "cc0" as const, bank: 128 }],
    ["cc32 bank above 127", { bankSelect: "cc32" as const, bank: 128 }],
    ["cc0 bank below 0", { bankSelect: "cc0" as const, bank: -1 }],
    ["both bank above 16383", { bankSelect: "both" as const, bank: 16384 }],
    ["both bank below 0", { bankSelect: "both" as const, bank: -1 }],
  ])("rejects %s", (_, { bankSelect, bank }) => {
    expect(() => encodeProgramChange({ program: 1, channel: 1, programBase: 1, bankSelect, bank })).toThrow();
  });
});

describe("encodeProgramChange without a bank", () => {
  it.each(["cc0", "cc32", "both"] as const)("sends only the Program Change on a %s device", (bankSelect) => {
    expect(encodeProgramChange({ program: 5, channel: 1, programBase: 1, bankSelect })).toEqual([[0xc0, 4]]);
  });
});

describe("encodeControlChange", () => {
  it("builds a Control Change on the channel's status nibble", () => {
    expect(encodeControlChange({ controller: 7, value: 100, channel: 1 })).toEqual([0xb0, 7, 100]);
  });

  it("maps channel 16 to the status nibble", () => {
    expect(encodeControlChange({ controller: 0, value: 0, channel: 16 })).toEqual([0xbf, 0, 0]);
  });

  it.each([
    ["a controller below 0", { controller: -1, value: 0, channel: 1 }],
    ["a controller above 127", { controller: 128, value: 0, channel: 1 }],
    ["a value below 0", { controller: 0, value: -1, channel: 1 }],
    ["a value above 127", { controller: 0, value: 128, channel: 1 }],
    ["a channel below 1", { controller: 0, value: 0, channel: 0 }],
    ["a channel above 16", { controller: 0, value: 0, channel: 17 }],
  ])("rejects %s", (_, input) => {
    expect(() => encodeControlChange(input)).toThrow();
  });
});

describe("noteOnBytes", () => {
  it("builds a Note On with status 0x90 on the channel's nibble", () => {
    expect(noteOnBytes({ note: 60, velocity: 100, channel: 1 })).toEqual([0x90, 60, 100]);
  });

  it("maps channel 16 to the status nibble", () => {
    expect(noteOnBytes({ note: 0, velocity: 0, channel: 16 })).toEqual([0x9f, 0, 0]);
  });

  it.each([
    ["a note below 0", { note: -1, velocity: 0, channel: 1 }],
    ["a note above 127", { note: 128, velocity: 0, channel: 1 }],
    ["a velocity below 0", { note: 0, velocity: -1, channel: 1 }],
    ["a velocity above 127", { note: 0, velocity: 128, channel: 1 }],
    ["a channel out of range", { note: 0, velocity: 0, channel: 17 }],
  ])("rejects %s", (_, input) => {
    expect(() => noteOnBytes(input)).toThrow();
  });
});

describe("noteOffBytes", () => {
  it("builds a Note Off with status 0x80 and a zero release velocity", () => {
    expect(noteOffBytes({ note: 60, channel: 1 })).toEqual([0x80, 60, 0]);
  });

  it("maps channel 16 to the status nibble", () => {
    expect(noteOffBytes({ note: 0, channel: 16 })).toEqual([0x8f, 0, 0]);
  });

  it.each([
    ["a note below 0", { note: -1, channel: 1 }],
    ["a note above 127", { note: 128, channel: 1 }],
    ["a channel out of range", { note: 0, channel: 0 }],
  ])("rejects %s", (_, input) => {
    expect(() => noteOffBytes(input)).toThrow();
  });
});

describe("encodeTransport (realtime)", () => {
  const realtime: TransportProfile = { type: "realtime" };

  it.each([
    ["play", 0xfa],
    ["stop", 0xfc],
    ["continue", 0xfb],
  ] as const)("encodes %s as a single realtime byte", (action, byte) => {
    expect(encodeTransport(realtime, action, 1)).toEqual([{ bytes: [byte], delayMs: 0 }]);
  });

  it("rejects record, which realtime transport has no message for", () => {
    expect(() => encodeTransport(realtime, "record", 1)).toThrow();
  });
});

describe("encodeTransport (mmc)", () => {
  const mmc: TransportProfile = { type: "mmc", deviceId: 0x7f };

  it.each([
    ["play", 0x02],
    ["stop", 0x01],
    ["record", 0x06],
  ] as const)("wraps %s in an MMC SysEx frame", (action, command) => {
    expect(encodeTransport(mmc, action, 1)).toEqual([{ bytes: [0xf0, 0x7f, 0x7f, 0x06, command, 0xf7], delayMs: 0 }]);
  });

  it("uses the profile's MMC device id in the frame", () => {
    expect(encodeTransport({ type: "mmc", deviceId: 3 }, "play", 1)).toEqual([
      { bytes: [0xf0, 0x7f, 3, 0x06, 0x02, 0xf7], delayMs: 0 },
    ]);
  });

  it("rejects continue, which MMC has no command for", () => {
    expect(() => encodeTransport(mmc, "continue", 1)).toThrow();
  });

  it.each([
    ["a device id below 0", -1],
    ["a device id above 127", 128],
  ])("rejects %s", (_, deviceId) => {
    expect(() => encodeTransport({ type: "mmc", deviceId }, "play", 1)).toThrow();
  });
});

describe("encodeTransport (custom)", () => {
  const custom: TransportProfile = {
    type: "custom",
    actions: {
      play: { type: "cc", controller: 102, value: 127 },
      stop: { type: "program", program: 2 },
    },
  };

  it("encodes a custom action's Control Change on the device's channel", () => {
    expect(encodeTransport(custom, "play", 5)).toEqual([{ bytes: [0xb4, 102, 127], delayMs: 0 }]);
  });

  it("encodes a custom Program Change action using the device channel and base 0", () => {
    expect(encodeTransport(custom, "stop", 1)).toEqual([{ bytes: [0xc0, 2], delayMs: 0 }]);
  });

  it("releases a custom note action after its duration", () => {
    const profile: TransportProfile = {
      type: "custom",
      actions: { play: { type: "note", note: 60, velocity: 100, durationMs: 250 } },
    };
    expect(encodeTransport(profile, "play", 2)).toEqual([
      { bytes: [0x91, 60, 100], delayMs: 0 },
      { bytes: [0x81, 60, 0], delayMs: 250 },
    ]);
  });

  it("rejects an action the custom profile does not define", () => {
    expect(() => encodeTransport(custom, "record", 1)).toThrow();
  });
});

describe("encodeTransport (none)", () => {
  it("rejects any action for a device with no transport", () => {
    expect(() => encodeTransport({ type: "none" }, "play", 1)).toThrow();
  });
});

describe("parseHex", () => {
  it("parses a plain channel message into its byte array", () => {
    expect(parseHex("C004")).toEqual([0xc0, 0x04]);
  });

  it("normalizes case", () => {
    expect(parseHex("f0f7")).toEqual([0xf0, 0xf7]);
  });

  it("ignores whitespace between byte pairs", () => {
    expect(parseHex("F0 7F 7F 06 02 F7")).toEqual([0xf0, 0x7f, 0x7f, 0x06, 0x02, 0xf7]);
  });

  it("accepts a minimal SysEx frame that starts F0 and ends F7", () => {
    expect(parseHex("F0 41 F7")).toEqual([0xf0, 0x41, 0xf7]);
  });

  it.each([
    ["empty input", ""],
    ["only whitespace", "   "],
    ["an odd number of hex digits", "C0 0"],
    ["a non-hex character", "C0ZZ"],
    ["a SysEx that starts F0 but does not end F7", "F0 41 10"],
  ])("rejects %s", (_, hex) => {
    expect(() => parseHex(hex)).toThrow();
  });

  it.each([
    ["a three-byte channel message", "90 3C 64", [0x90, 0x3c, 0x64]],
    ["a two-byte channel message", "D0 40", [0xd0, 0x40]],
    ["a song position", "F2 00 10", [0xf2, 0x00, 0x10]],
    ["a song select", "F3 05", [0xf3, 0x05]],
    ["a one-byte realtime message", "FA", [0xfa]],
  ])("accepts %s", (_, hex, bytes) => {
    expect(parseHex(hex)).toEqual(bytes);
  });

  it.each([
    ["a message with no status byte", "04", "must start with a status byte"],
    ["a message that is too short", "C0", "must be 2 bytes long"],
    ["a message that is too long", "FA 00", "must be 1 byte long"],
    ["several messages in one step", "C0 04 C0 05", "must be 2 bytes long"],
    ["a status byte where data belongs", "B0 07 90", "data bytes must be 00-7F"],
    ["a status byte inside SysEx", "F0 C0 F7", "data bytes must be 00-7F"],
    ["a lone F7", "F7", "not a valid MIDI status byte"],
    ["an undefined status byte", "F4", "not a valid MIDI status byte"],
  ])("rejects %s", (_, hex, message) => {
    expect(() => parseHex(hex)).toThrow(message);
  });

  it("names the malformed SysEx problem", () => {
    expect(() => parseHex("F0 41 10")).toThrow("SysEx message must end with F7");
  });
});
