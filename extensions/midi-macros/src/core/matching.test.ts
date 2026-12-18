import { describe, expect, it } from "vitest";
import { matchDevicePort } from "./matching";
import type { Destination } from "./destinations";
import type { PortRef } from "./model";

const port: PortRef = { uniqueId: -961784103, displayName: "Pedal" };
const online: Destination = { uniqueId: -961784103, displayName: "Pedal", isOnline: true };

describe("matchDevicePort", () => {
  it("matches an online destination with the same uniqueId, including negative IDs", () => {
    expect(matchDevicePort([online], port)).toEqual({ status: "matched", uniqueId: -961784103, updatedId: false });
  });

  it("prefers the uniqueId match even when a differently-named destination shares the id", () => {
    const renamed: Destination = { uniqueId: -961784103, displayName: "Renamed Pedal", isOnline: true };
    expect(matchDevicePort([renamed], port)).toEqual({ status: "matched", uniqueId: -961784103, updatedId: false });
  });

  it("falls back to the one online destination with the exact same displayName and signals an id update", () => {
    const moved: Destination = { uniqueId: 42, displayName: "Pedal", isOnline: true };
    expect(matchDevicePort([moved], port)).toEqual({ status: "matched", uniqueId: 42, updatedId: true });
  });

  it("does not match on a prefix of the displayName", () => {
    const prefixed: Destination = { uniqueId: 42, displayName: "Pedal (Rear)", isOnline: true };
    expect(matchDevicePort([prefixed], port)).toEqual({ status: "unavailable" });
  });

  it("never guesses when several online destinations share the name", () => {
    const first: Destination = { uniqueId: 42, displayName: "Pedal", isOnline: true };
    const second: Destination = { uniqueId: 43, displayName: "Pedal", isOnline: true };
    expect(matchDevicePort([first, second], port)).toEqual({ status: "unavailable" });
  });

  it("is unavailable when the known destination is present but offline", () => {
    expect(matchDevicePort([{ ...online, isOnline: false }], port)).toEqual({ status: "unavailable" });
  });

  it("ignores an offline id match but still matches a differently-ided online name match", () => {
    const offlineById: Destination = { ...online, isOnline: false };
    const onlineByName: Destination = { uniqueId: 42, displayName: "Pedal", isOnline: true };
    expect(matchDevicePort([offlineById, onlineByName], port)).toEqual({
      status: "matched",
      uniqueId: 42,
      updatedId: true,
    });
  });

  it("ignores offline duplicates so a single online name match still resolves", () => {
    const offlineDup: Destination = { uniqueId: 43, displayName: "Pedal", isOnline: false };
    const onlineByName: Destination = { uniqueId: 42, displayName: "Pedal", isOnline: true };
    expect(matchDevicePort([offlineDup, onlineByName], port)).toEqual({
      status: "matched",
      uniqueId: 42,
      updatedId: true,
    });
  });

  it("is unavailable with no destinations at all", () => {
    expect(matchDevicePort([], port)).toEqual({ status: "unavailable" });
  });
});
