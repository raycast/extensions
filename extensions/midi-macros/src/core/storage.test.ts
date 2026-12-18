import { describe, expect, it } from "vitest";
import { migrateStore, parseStore } from "./storage";
import type { Device, Preset } from "./model";

const device: Device = {
  id: "pedal",
  name: "Pedal",
  port: { uniqueId: -961784103, displayName: "Pedal" },
  channel: 1,
  programBase: 1,
  bankSelect: "none",
  transport: { type: "none" },
};

const preset: Preset = {
  id: "verse",
  name: "Verse",
  tags: ["set"],
  pinned: true,
  steps: [{ type: "transport", deviceId: "pedal", action: "play" }],
};

const store = { schemaVersion: 1 as const, devices: [device], presets: [preset] };

describe("parseStore", () => {
  it("returns a well-formed v1 store unchanged", () => {
    expect(parseStore(store)).toEqual(store);
  });

  it("accepts a store with empty devices and presets", () => {
    const empty = { schemaVersion: 1, devices: [], presets: [] };
    expect(parseStore(empty)).toEqual(empty);
  });

  it.each([
    ["a non-object", null],
    ["a missing schemaVersion", { devices: [], presets: [] }],
    ["a future schemaVersion", { schemaVersion: 2, devices: [], presets: [] }],
    ["a string schemaVersion", { schemaVersion: "1", devices: [], presets: [] }],
    ["missing devices", { schemaVersion: 1, presets: [] }],
    ["devices that are not an array", { schemaVersion: 1, devices: {}, presets: [] }],
    ["missing presets", { schemaVersion: 1, devices: [] }],
    ["presets that are not an array", { schemaVersion: 1, devices: [], presets: 3 }],
  ])("rejects %s", (_, value) => {
    expect(() => parseStore(value)).toThrow("Unexpected stored data");
  });
});

describe("migrateStore", () => {
  it("returns a well-formed current store as the current shape", () => {
    expect(migrateStore(store)).toEqual(store);
  });

  it("rejects an unknown schemaVersion with a descriptive error", () => {
    expect(() => migrateStore({ schemaVersion: 2, devices: [], presets: [] })).toThrow("schemaVersion");
  });

  it("rejects a missing schemaVersion", () => {
    expect(() => migrateStore({ devices: [], presets: [] })).toThrow("schemaVersion");
  });
});
