import { describe, expect, it } from "vitest";
import type { Device, Preset } from "./model";
import type { Store } from "./storage";
import { importStore, mergeStores, parseImport, serializeExport, upsertById } from "./transfer";

const synth: Device = {
  id: "synth",
  name: "Synth",
  port: { uniqueId: 10, displayName: "Synth Out" },
  channel: 1,
  programBase: 0,
  bankSelect: "cc0",
  transport: { type: "realtime" },
};

const pedal: Device = {
  id: "pedal",
  name: "Pedal",
  port: { uniqueId: -961784103, displayName: "Pedal" },
  channel: 3,
  programBase: 1,
  bankSelect: "none",
  transport: {
    type: "custom",
    actions: { play: { type: "cc", controller: 80, value: 127 } },
  },
};

const verse: Preset = {
  id: "verse",
  name: "Verse",
  tags: ["set"],
  pinned: true,
  steps: [
    { type: "message", deviceId: "synth", message: { type: "program", program: 12 } },
    { type: "transport", deviceId: "pedal", action: "play" },
    { type: "wait", ms: 100 },
    { type: "raw", deviceId: "synth", hex: "F0 7F 7F 06 02 F7" },
  ],
};

const store: Store = { schemaVersion: 1, devices: [synth, pedal], presets: [verse] };

function roundTrip(s: Store): Store {
  return parseImport(serializeExport(s));
}

describe("serializeExport", () => {
  it("writes the store envelope with a format marker and exportedAt", () => {
    const parsed = JSON.parse(serializeExport(store));
    expect(parsed.format).toBe("midi-macros");
    expect(typeof parsed.exportedAt).toBe("string");
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.devices).toHaveLength(2);
    expect(parsed.presets).toHaveLength(1);
  });
});

describe("parseImport", () => {
  it("round-trips a store through serializeExport unchanged", () => {
    expect(roundTrip(store)).toEqual(store);
  });

  it("rejects JSON that is not an export (missing format marker)", () => {
    const raw = JSON.stringify({ schemaVersion: 1, devices: [], presets: [] });
    expect(() => parseImport(raw)).toThrow(/format/i);
  });

  it("rejects a wrong format marker", () => {
    const raw = JSON.stringify({ format: "something-else", schemaVersion: 1, devices: [], presets: [] });
    expect(() => parseImport(raw)).toThrow(/format/i);
  });

  it("rejects malformed JSON", () => {
    expect(() => parseImport("{not json")).toThrow();
  });

  it("rejects an unknown schema version", () => {
    const raw = JSON.stringify({ format: "midi-macros", schemaVersion: 99, devices: [], presets: [] });
    expect(() => parseImport(raw)).toThrow(/schemaVersion/);
  });

  it("accepts an empty store", () => {
    const raw = serializeExport({ schemaVersion: 1, devices: [], presets: [] });
    expect(parseImport(raw)).toEqual({ schemaVersion: 1, devices: [], presets: [] });
  });

  describe("device validation", () => {
    function importWithDevice(device: unknown) {
      const raw = JSON.stringify({ format: "midi-macros", schemaVersion: 1, devices: [device], presets: [] });
      return () => parseImport(raw);
    }

    it("rejects a non-string id", () => {
      expect(importWithDevice({ ...synth, id: 5 })).toThrow();
    });

    it("rejects a non-string name", () => {
      expect(importWithDevice({ ...synth, name: 5 })).toThrow();
    });

    it("rejects a non-integer port uniqueId", () => {
      expect(importWithDevice({ ...synth, port: { uniqueId: 1.5, displayName: "x" } })).toThrow();
    });

    it("rejects a channel outside 1-16", () => {
      expect(importWithDevice({ ...synth, channel: 17 })).toThrow();
      expect(importWithDevice({ ...synth, channel: 0 })).toThrow();
    });

    it("rejects a programBase that is not 0 or 1", () => {
      expect(importWithDevice({ ...synth, programBase: 2 })).toThrow();
    });

    it("rejects an unknown bankSelect", () => {
      expect(importWithDevice({ ...synth, bankSelect: "cc99" })).toThrow();
    });

    it("rejects an unknown transport type", () => {
      expect(importWithDevice({ ...synth, transport: { type: "wobble" } })).toThrow();
    });

    it("rejects a custom transport with an invalid channel message", () => {
      expect(
        importWithDevice({
          ...pedal,
          transport: { type: "custom", actions: { play: { type: "cc", controller: 200, value: 0 } } },
        }),
      ).toThrow();
    });

    it("accepts valid devices of every transport type", () => {
      const devices = [
        synth,
        pedal,
        { ...synth, id: "mmc", transport: { type: "mmc", deviceId: 127 } },
        { ...synth, id: "none", transport: { type: "none" } },
      ];
      const raw = JSON.stringify({ format: "midi-macros", schemaVersion: 1, devices, presets: [] });
      expect(parseImport(raw).devices).toHaveLength(4);
    });
  });

  describe("preset/step validation", () => {
    function importWithPreset(preset: unknown, devices: Device[] = [synth, pedal]) {
      const raw = JSON.stringify({ format: "midi-macros", schemaVersion: 1, devices, presets: [preset] });
      return () => parseImport(raw);
    }

    it("rejects a step with an invalid channel message", () => {
      const bad: Preset = {
        ...verse,
        steps: [{ type: "message", deviceId: "synth", message: { type: "cc", controller: 999, value: 0 } }],
      };
      expect(importWithPreset(bad)).toThrow();
    });

    it("rejects a step whose deviceId resolves to nothing", () => {
      const bad: Preset = {
        ...verse,
        steps: [{ type: "transport", deviceId: "ghost", action: "play" }],
      };
      expect(importWithPreset(bad)).toThrow(/ghost/);
    });

    it("names the problem a macro, the user-facing term, in its error", () => {
      const bad: Preset = {
        ...verse,
        steps: [{ type: "transport", deviceId: "ghost", action: "play" }],
      };
      expect(importWithPreset(bad)).toThrow(/^Macro "/);
      expect(importWithPreset({ ...verse, id: "" })).toThrow(/^Macro has a missing or invalid id/);
    });

    it("accepts a step whose deviceId resolves to an existing (not imported) device", () => {
      // The preset references `synth`, which is not in the imported device list but is passed as existing.
      const preset: Preset = {
        ...verse,
        steps: [{ type: "transport", deviceId: "synth", action: "play" }],
      };
      const raw = JSON.stringify({ format: "midi-macros", schemaVersion: 1, devices: [], presets: [preset] });
      expect(parseImport(raw, [synth]).presets).toHaveLength(1);
    });
  });
});

describe("upsertById", () => {
  it("appends when no id matches", () => {
    expect(upsertById([synth], pedal)).toEqual([synth, pedal]);
  });

  it("replaces in place when an id matches", () => {
    const renamed = { ...synth, name: "Synth 2" };
    expect(upsertById([synth, pedal], renamed)).toEqual([renamed, pedal]);
  });
});

describe("mergeStores", () => {
  it("merges by upserting ids and returns counts", () => {
    const current: Store = { schemaVersion: 1, devices: [synth], presets: [] };
    const incoming: Store = { schemaVersion: 1, devices: [pedal], presets: [verse] };
    const result = mergeStores(current, incoming, "merge");
    expect(result.store.devices).toEqual([synth, pedal]);
    expect(result.store.presets).toEqual([verse]);
    expect(result.counts).toEqual({ devices: 1, presets: 1 });
  });

  it("merge is idempotent", () => {
    const once = mergeStores(store, store, "merge").store;
    const twice = mergeStores(once, store, "merge").store;
    expect(twice).toEqual(store);
  });

  it("merge replaces an existing id rather than duplicating it", () => {
    const current: Store = { schemaVersion: 1, devices: [synth], presets: [] };
    const renamed = { ...synth, name: "Renamed" };
    const incoming: Store = { schemaVersion: 1, devices: [renamed], presets: [] };
    const result = mergeStores(current, incoming, "merge");
    expect(result.store.devices).toEqual([renamed]);
    expect(result.counts.devices).toBe(1);
  });

  it("replace swaps everything and counts the incoming store", () => {
    const current: Store = { schemaVersion: 1, devices: [synth, pedal], presets: [verse] };
    const incoming: Store = { schemaVersion: 1, devices: [pedal], presets: [] };
    const result = mergeStores(current, incoming, "replace");
    expect(result.store).toEqual(incoming);
    expect(result.counts).toEqual({ devices: 1, presets: 0 });
  });
});

describe("importStore", () => {
  // A file that carries only a macro, whose step targets a device that exists only locally.
  const usesSavedSynth: Preset = {
    id: "solo",
    name: "Solo",
    tags: [],
    pinned: false,
    steps: [{ type: "message", deviceId: "synth", message: { type: "cc", controller: 1, value: 2 } }],
  };
  const file = serializeExport({ schemaVersion: 1, devices: [], presets: [usesSavedSynth] });
  const current: Store = { schemaVersion: 1, devices: [synth], presets: [] };

  it("lets a merged macro use a device that is already saved", () => {
    const { store: merged, counts } = importStore(file, current, "merge");
    expect(merged.devices).toEqual([synth]);
    expect(merged.presets).toEqual([usesSavedSynth]);
    expect(counts).toEqual({ devices: 0, presets: 1 });
  });

  it("rejects a replace whose macros need a device the replace would delete", () => {
    expect(() => importStore(file, current, "replace")).toThrow(/unknown device "synth"/);
  });
});

describe("parseImport step and macro shapes", () => {
  function withPreset(preset: unknown): string {
    return JSON.stringify({ format: "midi-macros", schemaVersion: 1, devices: [synth], presets: [preset] });
  }

  it("names an unknown step type instead of failing obscurely", () => {
    const raw = withPreset({ ...verse, steps: [{ type: "teleport", deviceId: "synth" }] });
    expect(() => parseImport(raw)).toThrow('Macro "Verse": step 1 has unknown type "teleport"');
  });

  it("rejects tags that are not all strings", () => {
    expect(() => parseImport(withPreset({ ...verse, steps: [], tags: ["ok", 3] }))).toThrow(
      'Macro "Verse": tags must be strings',
    );
  });

  it("rejects a pinned flag that is not a boolean", () => {
    expect(() => parseImport(withPreset({ ...verse, steps: [], pinned: "yes" }))).toThrow(
      'Macro "Verse": pinned must be true or false',
    );
  });
});
