import { describe, expect, it } from "vitest";
import type { Destination } from "./destinations";
import type { Device, Preset } from "./model";
import { encodePreset, summarizeSend } from "./preset";
import type { SendResult } from "./sending";

// A device whose stored uniqueId matches an online destination of the same name. The port is
// resolved by matchDevicePort, so only online destinations with this id/name are reachable.
const synth: Device = {
  id: "synth",
  name: "Synth",
  port: { uniqueId: 10, displayName: "Synth Out" },
  channel: 1,
  programBase: 0,
  bankSelect: "none",
  transport: { type: "realtime" },
};

const pedal: Device = {
  id: "pedal",
  name: "Pedal",
  port: { uniqueId: 20, displayName: "Pedal Out" },
  channel: 3,
  programBase: 1,
  bankSelect: "none",
  transport: { type: "none" },
};

const looper: Device = {
  id: "looper",
  name: "Microcosm",
  port: { uniqueId: 30, displayName: "Microcosm Out" },
  channel: 5,
  programBase: 0,
  bankSelect: "none",
  transport: { type: "mmc", deviceId: 127 },
};

const synthOnline: Destination = { uniqueId: 10, displayName: "Synth Out", isOnline: true };
const pedalOnline: Destination = { uniqueId: 20, displayName: "Pedal Out", isOnline: true };
const looperOnline: Destination = { uniqueId: 30, displayName: "Microcosm Out", isOnline: true };

function preset(steps: Preset["steps"], name = "Verse"): Preset {
  return { id: "p", name, tags: [], pinned: false, steps };
}

describe("encodePreset", () => {
  it("encodes a single Program Change at offset 0 to the matched uniqueId", () => {
    const result = encodePreset(
      preset([{ type: "message", deviceId: "synth", message: { type: "program", program: 42 } }]),
      [synth],
      [synthOnline],
    );
    expect(result).toEqual({
      messages: [{ uniqueId: 10, bytes: [0xc0, 42], offsetMs: 0 }],
      recipients: [{ id: "synth", name: "Synth" }],
      unavailable: [],
    });
  });

  it("subtracts the device programBase so the stored program matches the hardware display", () => {
    const result = encodePreset(
      preset([{ type: "message", deviceId: "pedal", message: { type: "program", program: 1 } }]),
      [pedal],
      [pedalOnline],
    );
    // channel 3 -> status 0xC2, program 1 with base 1 -> data byte 0
    expect(result.messages).toEqual([{ uniqueId: 20, bytes: [0xc2, 0x00], offsetMs: 0 }]);
  });

  it("emits bank-select CCs as their own messages before the Program Change", () => {
    const device: Device = { ...synth, bankSelect: "both" };
    const result = encodePreset(
      preset([{ type: "message", deviceId: "synth", message: { type: "program", program: 5, bank: 300 } }]),
      [device],
      [synthOnline],
    );
    // bank 300 -> MSB 2, LSB 44, then PC 5 on channel 1
    expect(result.messages).toEqual([
      { uniqueId: 10, bytes: [0xb0, 0, 2], offsetMs: 0 },
      { uniqueId: 10, bytes: [0xb0, 32, 44], offsetMs: 0 },
      { uniqueId: 10, bytes: [0xc0, 5], offsetMs: 0 },
    ]);
  });

  it("encodes a Control Change as one message", () => {
    const result = encodePreset(
      preset([{ type: "message", deviceId: "pedal", message: { type: "cc", controller: 102, value: 64 } }]),
      [pedal],
      [pedalOnline],
    );
    expect(result.messages).toEqual([{ uniqueId: 20, bytes: [0xb2, 102, 64], offsetMs: 0 }]);
  });

  it("encodes a note as a Note On at the step offset and a Note Off at offset + durationMs", () => {
    const result = encodePreset(
      preset([
        { type: "message", deviceId: "synth", message: { type: "note", note: 60, velocity: 100, durationMs: 250 } },
      ]),
      [synth],
      [synthOnline],
    );
    expect(result.messages).toEqual([
      { uniqueId: 10, bytes: [0x90, 60, 100], offsetMs: 0 },
      { uniqueId: 10, bytes: [0x80, 60, 0], offsetMs: 250 },
    ]);
  });

  it("encodes a transport step via the device transport profile", () => {
    const result = encodePreset(
      preset([{ type: "transport", deviceId: "looper", action: "play" }]),
      [looper],
      [looperOnline],
    );
    // MMC play: F0 7F 7F 06 02 F7
    expect(result.messages).toEqual([{ uniqueId: 30, bytes: [0xf0, 0x7f, 0x7f, 0x06, 0x02, 0xf7], offsetMs: 0 }]);
  });

  describe("with a custom transport action that is a note", () => {
    const withNote = (durationMs: number): Device => ({
      ...synth,
      transport: { type: "custom", actions: { play: { type: "note", note: 60, velocity: 100, durationMs } } },
    });
    const steps: Preset["steps"] = [
      { type: "wait", ms: 50 },
      { type: "transport", deviceId: "synth", action: "play" },
    ];

    it("holds the note for its duration", () => {
      expect(encodePreset(preset(steps), [withNote(250)], [synthOnline]).messages).toEqual([
        { uniqueId: 10, bytes: [0x90, 60, 100], offsetMs: 50 },
        { uniqueId: 10, bytes: [0x80, 60, 0], offsetMs: 300 },
      ]);
    });

    it("rejects an invalid duration", () => {
      expect(() => encodePreset(preset(steps), [withNote(-5)], [synthOnline])).toThrow(
        "Note duration must be 0 ms or more",
      );
    });
  });

  it("encodes a raw/SysEx step from its hex", () => {
    const result = encodePreset(
      preset([{ type: "raw", deviceId: "synth", hex: "F0 7E 00 06 01 F7" }]),
      [synth],
      [synthOnline],
    );
    expect(result.messages).toEqual([{ uniqueId: 10, bytes: [0xf0, 0x7e, 0x00, 0x06, 0x01, 0xf7], offsetMs: 0 }]);
  });

  it("advances the cumulative offset by each wait's ms without emitting anything for the wait", () => {
    const result = encodePreset(
      preset([
        { type: "message", deviceId: "synth", message: { type: "program", program: 1 } },
        { type: "wait", ms: 100 },
        { type: "message", deviceId: "synth", message: { type: "cc", controller: 7, value: 64 } },
      ]),
      [synth],
      [synthOnline],
    );
    expect(result.messages).toEqual([
      { uniqueId: 10, bytes: [0xc0, 1], offsetMs: 0 },
      { uniqueId: 10, bytes: [0xb0, 7, 64], offsetMs: 100 },
    ]);
  });

  it("keeps a note's duration independent of the running wait offset", () => {
    const result = encodePreset(
      preset([
        { type: "wait", ms: 50 },
        { type: "message", deviceId: "synth", message: { type: "note", note: 64, velocity: 80, durationMs: 200 } },
      ]),
      [synth],
      [synthOnline],
    );
    expect(result.messages).toEqual([
      { uniqueId: 10, bytes: [0x90, 64, 80], offsetMs: 50 },
      { uniqueId: 10, bytes: [0x80, 64, 0], offsetMs: 250 },
    ]);
  });

  it("skips steps for an unavailable device and collects its name", () => {
    const result = encodePreset(
      preset([
        { type: "message", deviceId: "synth", message: { type: "program", program: 1 } },
        { type: "message", deviceId: "looper", message: { type: "cc", controller: 1, value: 1 } },
      ]),
      [synth, looper],
      [synthOnline], // looper offline/absent
    );
    expect(result.messages).toEqual([{ uniqueId: 10, bytes: [0xc0, 1], offsetMs: 0 }]);
    expect(result.unavailable).toEqual(["Microcosm"]);
  });

  it("does not repeat an unavailable device name when it has several steps", () => {
    const result = encodePreset(
      preset([
        { type: "message", deviceId: "looper", message: { type: "cc", controller: 1, value: 1 } },
        { type: "message", deviceId: "looper", message: { type: "cc", controller: 2, value: 2 } },
      ]),
      [looper],
      [],
    );
    expect(result.messages).toEqual([]);
    expect(result.unavailable).toEqual(["Microcosm"]);
  });

  it("treats a step whose deviceId is not among the devices as unavailable, using the raw id as its name", () => {
    const result = encodePreset(
      preset([{ type: "message", deviceId: "ghost", message: { type: "cc", controller: 1, value: 1 } }]),
      [synth],
      [synthOnline],
    );
    expect(result.messages).toEqual([]);
    expect(result.unavailable).toEqual(["ghost"]);
  });

  it("still advances the offset through a wait when a neighbouring step is skipped", () => {
    const result = encodePreset(
      preset([
        { type: "message", deviceId: "looper", message: { type: "cc", controller: 1, value: 1 } }, // skipped
        { type: "wait", ms: 100 },
        { type: "message", deviceId: "synth", message: { type: "cc", controller: 7, value: 64 } },
      ]),
      [synth, looper],
      [synthOnline], // looper unavailable
    );
    // synth CC still lands at offset 100 even though the skipped step emitted nothing
    expect(result.messages).toEqual([{ uniqueId: 10, bytes: [0xb0, 7, 64], offsetMs: 100 }]);
    expect(result.unavailable).toEqual(["Microcosm"]);
  });

  it("sends to the other two devices when one of three is unavailable, preserving wait timing", () => {
    const result = encodePreset(
      preset([
        { type: "message", deviceId: "synth", message: { type: "program", program: 3 } },
        { type: "wait", ms: 20 },
        { type: "message", deviceId: "looper", message: { type: "cc", controller: 1, value: 1 } }, // unavailable
        { type: "wait", ms: 30 },
        { type: "message", deviceId: "pedal", message: { type: "program", program: 2 } },
      ]),
      [synth, pedal, looper],
      [synthOnline, pedalOnline], // looper absent
    );
    expect(result.messages).toEqual([
      { uniqueId: 10, bytes: [0xc0, 3], offsetMs: 0 },
      // looper CC skipped; its wait before pedal still counts
      { uniqueId: 20, bytes: [0xc2, 0x01], offsetMs: 50 },
    ]);
    expect(result.unavailable).toEqual(["Microcosm"]);
  });

  it("deduplicates unavailable names in first-seen order across many devices", () => {
    const result = encodePreset(
      preset([
        { type: "message", deviceId: "looper", message: { type: "cc", controller: 1, value: 1 } },
        { type: "message", deviceId: "pedal", message: { type: "cc", controller: 2, value: 2 } },
        { type: "message", deviceId: "looper", message: { type: "cc", controller: 3, value: 3 } },
      ]),
      [synth, pedal, looper],
      [synthOnline], // pedal and looper both unavailable
    );
    expect(result.messages).toEqual([]);
    expect(result.unavailable).toEqual(["Microcosm", "Pedal"]);
  });

  it("names the recipient of every message, in message order", () => {
    const result = encodePreset(
      preset([
        { type: "message", deviceId: "synth", message: { type: "note", note: 60, velocity: 100, durationMs: 10 } },
        { type: "message", deviceId: "looper", message: { type: "cc", controller: 1, value: 1 } }, // unavailable
        { type: "message", deviceId: "pedal", message: { type: "program", program: 2 } },
      ]),
      [synth, pedal, looper],
      [synthOnline, pedalOnline],
    );
    expect(result.recipients.map(({ name }) => name)).toEqual(["Synth", "Synth", "Pedal"]);
  });

  it("lists two unavailable devices that share a name separately", () => {
    const result = encodePreset(
      preset([
        { type: "message", deviceId: "looper", message: { type: "cc", controller: 1, value: 1 } },
        { type: "message", deviceId: "looper-2", message: { type: "cc", controller: 1, value: 1 } },
      ]),
      [looper, { ...looper, id: "looper-2" }],
      [],
    );
    expect(result.unavailable).toEqual(["Microcosm", "Microcosm"]);
  });

  describe("all-or-nothing validation", () => {
    it.each([-1, NaN, Infinity])("throws on a wait of %s ms", (ms) => {
      expect(() => encodePreset(preset([{ type: "wait", ms }]), [], [])).toThrow("Wait must be 0 ms or more");
    });

    it.each([-5, NaN, Infinity])("throws on a note duration of %s ms, which would leave the note on", (durationMs) => {
      const step = {
        type: "message",
        deviceId: "synth",
        message: { type: "note", note: 60, velocity: 100, durationMs },
      } as const;
      expect(() => encodePreset(preset([step]), [synth], [synthOnline])).toThrow("Note duration must be 0 ms or more");
    });

    it("accepts a message at the ten-minute limit", () => {
      const steps: Preset["steps"] = [
        { type: "wait", ms: 600_000 },
        { type: "message", deviceId: "synth", message: { type: "cc", controller: 1, value: 1 } },
      ];
      expect(encodePreset(preset(steps), [synth], [synthOnline]).messages[0].offsetMs).toBe(600_000);
    });

    it.each([
      [
        "waits add up",
        [
          { type: "wait", ms: 400_000 },
          { type: "wait", ms: 200_001 },
        ],
      ],
      [
        "a note ends",
        [
          { type: "wait", ms: 599_999 },
          { type: "message", deviceId: "synth", message: { type: "note", note: 60, velocity: 100, durationMs: 2 } },
        ],
      ],
    ] as [string, Preset["steps"]][])("throws when %s past the ten-minute limit", (_, steps) => {
      expect(() => encodePreset(preset(steps), [synth], [synthOnline])).toThrow("Macro is longer than 10 minutes");
    });

    it("throws and emits nothing when any step has an out-of-range program", () => {
      expect(() =>
        encodePreset(
          preset([
            { type: "message", deviceId: "synth", message: { type: "program", program: 1 } },
            { type: "message", deviceId: "synth", message: { type: "program", program: 200 } },
          ]),
          [synth],
          [synthOnline],
        ),
      ).toThrow("must be 0-127");
    });

    it("throws on malformed hex", () => {
      expect(() =>
        encodePreset(preset([{ type: "raw", deviceId: "synth", hex: "F0 7E ZZ" }]), [synth], [synthOnline]),
      ).toThrow("non-hex character");
    });

    it("throws on an unsupported transport action for the device profile", () => {
      expect(() =>
        encodePreset(
          preset([{ type: "transport", deviceId: "synth", action: "record" }]),
          [synth], // realtime has no Record
          [synthOnline],
        ),
      ).toThrow('Realtime transport does not support "record"');
    });

    it("validates even steps whose device is unavailable, so an invalid skipped step still throws", () => {
      expect(() =>
        encodePreset(
          preset([{ type: "message", deviceId: "looper", message: { type: "cc", controller: 999, value: 1 } }]),
          [looper],
          [], // looper unavailable, but the CC is still invalid
        ),
      ).toThrow("must be 0-127");
    });
  });
});

describe("summarizeSend", () => {
  const sent: SendResult = { isSent: true };
  const failed: SendResult = { isSent: false, error: "CoreMIDI error" };

  it("returns just the preset name when everything was sent and nothing was unavailable", () => {
    expect(summarizeSend("Verse", { recipients: [synth, pedal], unavailable: [] }, [sent, sent])).toBe("Verse");
  });

  it("reports a partial send with the unavailable device name", () => {
    expect(summarizeSend("Verse", { recipients: [synth, pedal], unavailable: ["Microcosm"] }, [sent, sent])).toBe(
      "Verse: sent to 2 of 3. Microcosm not connected",
    );
  });

  it("counts devices, not messages", () => {
    expect(summarizeSend("Verse", { recipients: [synth, synth], unavailable: ["Microcosm"] }, [sent, sent])).toBe(
      "Verse: sent to 1 of 2. Microcosm not connected",
    );
  });

  it("counts two devices that share a name separately", () => {
    const recipients = [synth, { ...synth, id: "synth-2" }];
    expect(summarizeSend("Verse", { recipients, unavailable: ["Microcosm"] }, [sent, sent])).toBe(
      "Verse: sent to 2 of 3. Microcosm not connected",
    );
  });

  it("joins several unavailable names", () => {
    expect(summarizeSend("Chorus", { recipients: [looper], unavailable: ["Pedal", "Synth"] }, [sent])).toBe(
      "Chorus: sent to 1 of 3. Pedal, Synth not connected",
    );
  });

  it("names a connected device whose message failed", () => {
    expect(summarizeSend("Verse", { recipients: [synth, pedal], unavailable: [] }, [sent, failed])).toBe(
      "Verse: sent to 1 of 2. Pedal failed",
    );
  });

  it("counts a device as failed when only some of its messages were sent", () => {
    expect(summarizeSend("Verse", { recipients: [synth, synth, pedal], unavailable: [] }, [sent, failed, sent])).toBe(
      "Verse: sent to 1 of 2. Synth failed",
    );
  });

  it("reports missing and failed devices together", () => {
    const encoded = { recipients: [synth, pedal], unavailable: ["Microcosm"] };
    expect(summarizeSend("Verse", encoded, [sent, failed])).toBe(
      "Verse: sent to 1 of 3. Microcosm not connected. Pedal failed",
    );
  });

  it("does not blame the connection when every message failed", () => {
    expect(summarizeSend("Verse", { recipients: [synth], unavailable: [] }, [failed])).toBe(
      "Verse: nothing sent. Synth failed",
    );
  });

  it("reports nothing sent when no device was connected", () => {
    expect(summarizeSend("Verse", { recipients: [], unavailable: ["Microcosm"] }, [])).toBe(
      "Verse: nothing sent. No devices connected",
    );
  });
});
