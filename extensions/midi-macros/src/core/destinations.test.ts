import { describe, expect, it } from "vitest";
import { parseDestinations } from "./destinations";

const pedal = { uniqueId: -961784103, displayName: "Pedal", isOnline: true };

describe("parseDestinations", () => {
  it("returns well-formed destinations unchanged, including negative IDs", () => {
    expect(parseDestinations([pedal])).toEqual([pedal]);
  });

  it("accepts an empty list", () => {
    expect(parseDestinations([])).toEqual([]);
  });

  it("rejects a value that is not a list", () => {
    expect(() => parseDestinations(null)).toThrow("Unexpected destination list from Swift");
  });

  it.each([
    ["a missing ID", { displayName: "Pedal", isOnline: true }],
    ["a fractional ID", { ...pedal, uniqueId: 1.5 }],
    ["a missing name", { uniqueId: 1, isOnline: true }],
    ["a missing online state", { uniqueId: 1, displayName: "Pedal" }],
    ["a null entry", null],
  ])("rejects a list containing %s", (_, entry) => {
    expect(() => parseDestinations([pedal, entry])).toThrow("Unexpected destination list from Swift");
  });
});
