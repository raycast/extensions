import { describe, expect, it, vi } from "vitest";
import {
  getGroupRows,
  getStateText,
  GroupRow,
  loadCardData,
  setGroupOn,
  turnOffAllLights,
} from "../src/widgets/rooms-and-zones";
import { BRIDGE_CONFIG_KEY } from "../src/helpers/constants";
import { getGroupedLightId } from "../src/helpers/tools";
import { getGroupedLightFromGroup } from "../src/helpers/hueResources";
import { storage } from "./raycast-stub";
import { BRIDGE_ID, closedAddress, puts, startBridge, USERNAME } from "./fakeBridge";
import { mdns } from "./mocks/bonjour";
import * as fixtures from "./fixtures/resources";

const link = async (username = USERNAME) => {
  const bridge = await startBridge();
  storage.set(BRIDGE_CONFIG_KEY, JSON.stringify({ ...bridge.config, username }));
  return bridge;
};

describe("getGroupRows", () => {
  const rows = getGroupRows(fixtures);

  it("lists rooms, then zones, each by name", () => {
    const byName = (names: string[]) => names.toSorted((a, b) => a.localeCompare(b));
    expect(rows.map(({ name }) => name)).toEqual([
      ...byName(fixtures.rooms.map(({ metadata }) => metadata.name)),
      ...byName(fixtures.zones.map(({ metadata }) => metadata.name)),
    ]);
  });

  it("shows each group as the bridge aggregates its grouped light", () => {
    for (const group of [...fixtures.rooms, ...fixtures.zones]) {
      const row = rows.find(({ id }) => id === group.id)!;
      const groupedLight = getGroupedLightFromGroup(fixtures.lights, group);
      const on = groupedLight?.on?.on ?? false;
      expect(row.groupedLightId).toBe(groupedLight?.id);
      expect(row.on).toBe(on);
      expect(row.brightness).toBe(
        on && groupedLight?.dimming ? Math.max(1, Math.round(groupedLight.dimming.brightness)) : undefined,
      );
    }
  });

  it("keeps the first 12 groups", () => {
    const rooms = Array.from({ length: 13 }, (_, index) => ({
      ...fixtures.rooms[0],
      id: `room-${index}`,
      metadata: { ...fixtures.rooms[0].metadata, name: `Room ${String(index).padStart(2, "0")}` },
    }));
    const kept = getGroupRows({ rooms, zones: fixtures.zones, lights: fixtures.lights });
    expect(kept.map(({ id }) => id)).toEqual(rooms.slice(0, 12).map(({ id }) => id));
  });
});

it.each([
  [{ lightCount: 0, on: false }, "No lights"],
  [{ lightCount: 2, on: false, brightness: undefined }, "Off"],
  [{ lightCount: 2, on: true, brightness: 37 }, "37%"],
  [{ lightCount: 1, on: true, brightness: undefined }, "On"],
])("getStateText(%o) is %s", (row, text) => {
  expect(getStateText(row as GroupRow)).toBe(text);
});

describe("loadCardData", () => {
  it("without a saved bridge, is not set up and contacts nothing", async () => {
    expect(await loadCardData()).toEqual({ status: "notSetUp" });
    expect(fetch).not.toHaveBeenCalled();
    expect(mdns.queries).toBe(0);
  });

  it("reads the groups with GETs only, on one session it closes", async () => {
    const bridge = await link();
    const data = await loadCardData();
    expect(data).toEqual({ status: "ok", rows: getGroupRows(fixtures) });
    expect(bridge.requests.every(({ method }) => method === "GET")).toBe(true);
    expect(new Set(bridge.requests.map(({ session }) => session))).toEqual(new Set([0]));
    await vi.waitFor(() => expect(bridge.sessions[0].closed).toBe(true));
  });

  it("is unauthorized when the bridge rejects the username", async () => {
    await link("removed-username");
    expect(await loadCardData()).toEqual({ status: "unauthorized" });
  });

  it("is unreachable at a dead address, without looking for the bridge elsewhere", async () => {
    storage.set(
      BRIDGE_CONFIG_KEY,
      JSON.stringify({ ipAddress: await closedAddress(), id: BRIDGE_ID, username: USERNAME }),
    );
    expect(await loadCardData()).toEqual({ status: "unreachable" });
    expect(fetch).not.toHaveBeenCalled();
    expect(mdns.queries).toBe(0);
  });
});

describe("actions", () => {
  const room = fixtures.rooms[0];
  const groupedLightId = getGroupedLightId(room)!;

  it.each([true, false])("setGroupOn(%s) sends exactly that state to the group's grouped light", async (on) => {
    const bridge = await link();
    await setGroupOn(groupedLightId, on);
    expect(puts(bridge)).toEqual([{ path: `/clip/v2/resource/grouped_light/${groupedLightId}`, body: { on: { on } } }]);
  });

  it("turnOffAllLights turns off the bridge_home grouped light", async () => {
    const bridge = await link();
    await turnOffAllLights();
    const allLightsId = getGroupedLightId(fixtures.bridgeHome[0]);
    expect(puts(bridge)).toEqual([
      { path: `/clip/v2/resource/grouped_light/${allLightsId}`, body: { on: { on: false } } },
    ]);
  });

  it("rejects at a dead address without looking for the bridge elsewhere", async () => {
    storage.set(
      BRIDGE_CONFIG_KEY,
      JSON.stringify({ ipAddress: await closedAddress(), id: BRIDGE_ID, username: USERNAME }),
    );
    await expect(setGroupOn(groupedLightId, false)).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    expect(mdns.queries).toBe(0);
  });
});
