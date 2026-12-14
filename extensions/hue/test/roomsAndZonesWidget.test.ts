import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closeHueClient,
  getGroupRows,
  getStateText,
  GroupRow,
  loadCardData,
  setGroupOn,
  switchRow,
  turnOffAllLights,
} from "../src/widgets/rooms-and-zones";
import { BRIDGE_CONFIG_KEY } from "../src/helpers/constants";
import { getGroupedLightId } from "../src/helpers/tools";
import { getGroupedLightFromGroup, getLightsFromGroup } from "../src/helpers/hueResources";
import { storage } from "./raycast-stub";
import { BRIDGE_ID, closedAddress, json, puts, resources, startBridge, USERNAME } from "./fakeBridge";
import { mdns } from "./mocks/bonjour";
import * as fixtures from "./fixtures/resources";

// The widget keeps its client between loads, so each test starts without one.
afterEach(closeHueClient);

const link = async (username = USERNAME) => {
  const bridge = await startBridge();
  storage.set(BRIDGE_CONFIG_KEY, JSON.stringify({ ...bridge.config, username }));
  return bridge;
};

const saveDeadBridge = async () =>
  storage.set(
    BRIDGE_CONFIG_KEY,
    JSON.stringify({ ipAddress: await closedAddress(), id: BRIDGE_ID, username: USERNAME }),
  );

const gets = (bridge: { requests: { method: string; path: string }[] }, path: string) =>
  bridge.requests.filter((request) => request.method === "GET" && request.path === path).length;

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
      const isDimmedOn = getLightsFromGroup(fixtures.lights, group).some((light) => light.on.on && light.dimming);
      expect(row.groupedLightId).toBe(groupedLight?.id);
      expect(row.on).toBe(on);
      expect(row.brightness).toBe(
        isDimmedOn && groupedLight?.dimming ? Math.max(1, Math.round(groupedLight.dimming.brightness)) : undefined,
      );
    }
  });

  it("shows no brightness when only a plug is on", () => {
    const plug = { ...fixtures.lights.find((light) => !light.dimming)!, on: { on: true } };
    const bulb = { ...fixtures.lights.find((light) => light.dimming)!, on: { on: false } };
    const room = {
      ...fixtures.rooms[0],
      children: [plug, bulb].map(({ id }) => ({ rid: id, rtype: "light" as const })),
    };
    const [row] = getGroupRows({ rooms: [room], zones: [], lights: [plug, bulb] });
    expect(row).toMatchObject({ on: true, brightness: undefined, lightCount: 2, lightsOn: 1 });
    expect(getStateText(row)).toBe("On");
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

describe("switchRow", () => {
  const row: GroupRow = { id: "a", name: "A", on: true, brightness: 40, lightCount: 3, lightsOn: 1 };

  it("turns every light off", () => {
    expect(switchRow(row, false)).toMatchObject({ on: false, brightness: undefined, lightsOn: 0 });
  });

  it("keeps the brightness of a group that was on, and drops a guess for one that was off", () => {
    expect(switchRow(row, true)).toMatchObject({ on: true, brightness: 40, lightsOn: 3 });
    expect(switchRow(switchRow(row, false), true)).toMatchObject({ on: true, brightness: undefined, lightsOn: 3 });
  });

  it("leaves a group without lights alone", () => {
    const empty = { ...row, on: false, lightCount: 0, lightsOn: 0 };
    expect(switchRow(empty, true)).toBe(empty);
  });
});

describe("loadCardData", () => {
  it("without a saved bridge, is not set up and contacts nothing", async () => {
    expect(await loadCardData()).toEqual({ status: "notSetUp" });
    expect(fetch).not.toHaveBeenCalled();
    expect(mdns.queries).toBe(0);
  });

  it("reads the groups with 6 GETs on one session", async () => {
    const bridge = await link();
    expect(await loadCardData()).toEqual({ status: "ok", rows: getGroupRows(fixtures) });
    expect(bridge.requests.map(({ method }) => method)).toEqual(Array(6).fill("GET"));
    expect(bridge.sessions).toHaveLength(1);
  });

  it("reuses its session for later loads, and closes it with closeHueClient", async () => {
    const bridge = await link();
    await loadCardData();
    await loadCardData();
    expect(bridge.sessions).toHaveLength(1);
    // The username is checked once, when connecting.
    expect(gets(bridge, "/clip/v2/resource/bridge")).toBe(1);
    expect(gets(bridge, "/clip/v2/resource/room")).toBe(2);
    closeHueClient();
    await vi.waitFor(() => expect(bridge.sessions[0].closed).toBe(true));
  });

  it("connects again after the bridge drops the session", async () => {
    const bridge = await link();
    await loadCardData();
    bridge.sessions[0].destroy();
    await vi.waitFor(async () => expect((await loadCardData()).status).toBe("ok"));
    expect(bridge.sessions.length).toBeGreaterThan(1);
  });

  it("is unauthorized when the bridge rejects the username", async () => {
    await link("removed-username");
    expect(await loadCardData()).toEqual({ status: "unauthorized" });
  });

  it("is unreachable at a dead address, without looking for the bridge elsewhere", async () => {
    await saveDeadBridge();
    expect(await loadCardData()).toEqual({ status: "unreachable" });
    expect(fetch).not.toHaveBeenCalled();
    expect(mdns.queries).toBe(0);
  });

  it("is unreachable at its deadline when the bridge stops answering", async () => {
    const bridge = await link();
    bridge.routes["GET /clip/v2/resource/room"] = () => {};
    const started = performance.now();
    // Test requests time out after 300 ms, so only the deadline can end the load sooner.
    expect(await loadCardData(50)).toEqual({ status: "unreachable" });
    expect(performance.now() - started).toBeLessThan(250);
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

  it("go out on the loads' session, and never while a load's GET is in flight", async () => {
    const bridge = await link();
    const slowRoute = bridge.routes["GET /clip/v2/resource/scene"];
    bridge.routes["GET /clip/v2/resource/scene"] = (stream, body, headers) =>
      setTimeout(() => slowRoute(stream, body, headers), 100);
    const [card] = await Promise.all([loadCardData(), setGroupOn(groupedLightId, false), loadCardData()]);
    expect(card.status).toBe("ok");
    expect(bridge.maxInFlight).toBe(1);
    expect(bridge.sessions).toHaveLength(1);
    const methods = bridge.requests.map(({ method }) => method);
    // The first load's 6 GETs, the PUT, then the second load's 5.
    expect(methods).toEqual([...Array(6).fill("GET"), "PUT", ...Array(5).fill("GET")]);
  });

  it("turnOffAllLights turns off the bridge_home grouped light", async () => {
    const bridge = await link();
    await turnOffAllLights();
    const allLightsId = getGroupedLightId(fixtures.bridgeHome[0]);
    expect(puts(bridge)).toEqual([
      { path: `/clip/v2/resource/grouped_light/${allLightsId}`, body: { on: { on: false } } },
    ]);
  });

  it("turnOffAllLights rejects without a PUT when the bridge has no bridge_home", async () => {
    const bridge = await link();
    bridge.routes["GET /clip/v2/resource/bridge_home"] = (stream) => json(stream, 200, resources([]));
    await expect(turnOffAllLights()).rejects.toThrow("The bridge reports no lights");
    expect(puts(bridge)).toEqual([]);
  });

  it("rejects at a dead address without looking for the bridge elsewhere", async () => {
    await saveDeadBridge();
    await expect(setGroupOn(groupedLightId, false)).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    expect(mdns.queries).toBe(0);
  });
});
