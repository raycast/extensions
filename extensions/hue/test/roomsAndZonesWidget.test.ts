import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CardData,
  closeHueClient,
  closeHueClientWhenIdle,
  getGroupRows,
  getLightRows,
  getStateText,
  GroupRow,
  loadCardData,
  parseLightNames,
  runChange,
  setGroupOn,
  setLightOn,
  switchLights,
  turnOffAllLights,
} from "../src/widgets/rooms-and-zones";
import { BRIDGE_CONFIG_KEY } from "../src/helpers/constants";
import { getGroupedLightId } from "../src/helpers/tools";
import { getGroupedLightFromGroup, getLightsFromGroup } from "../src/helpers/hueResources";
import { createHueClient } from "../src/lib/hueBridge";
import { showToast, storage } from "./raycast-stub";
import { BRIDGE_ID, closedAddress, html, json, puts, resources, startBridge, USERNAME } from "./fakeBridge";
import { mdns } from "./mocks/bonjour";
import * as fixtures from "./fixtures/resources";
import type { BridgeConfig } from "../src/lib/types";

// Lets a test hand the widget a client whose session already closed.
vi.mock("../src/lib/hueBridge", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/hueBridge")>();
  return { ...actual, createHueClient: vi.fn(actual.createHueClient) };
});

// The widget keeps its client and queue between loads, so each test waits for the last one's requests, a load left
// behind at its deadline included, and starts without a client.
afterEach(async () => {
  await closeHueClientWhenIdle();
  await new Promise((resolve) => setImmediate(resolve));
});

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
    expect(row).toMatchObject({ on: true, brightness: undefined, onLightIds: [plug.id] });
    expect(row.lightIds).toHaveLength(2);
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
  [{ lightIds: [], on: false }, "No lights"],
  [{ lightIds: ["1", "2"], on: false, brightness: undefined }, "Off"],
  [{ lightIds: ["1", "2"], on: true, brightness: 37 }, "37%"],
  [{ lightIds: ["1"], on: true, brightness: undefined }, "On"],
])("getStateText(%o) is %s", (row, text) => {
  expect(getStateText(row as GroupRow)).toBe(text);
});

describe("parseLightNames", () => {
  it("splits on commas, trims, lowercases and drops empty names", () => {
    expect(parseLightNames(" Desk Lamp ,, hue go,")).toEqual(["desk lamp", "hue go"]);
    expect(parseLightNames("")).toEqual([]);
    expect(parseLightNames()).toEqual([]);
  });

  it("keeps a repeated name once, at its first place, so no two rows share an id", () => {
    expect(parseLightNames("Hue Go, Desk Lamp, hue go")).toEqual(["hue go", "desk lamp"]);
  });
});

describe("getLightRows", () => {
  const [kitchen, , plug] = fixtures.lights;

  it("lists the named lights in the preference's order, matching the whole name in any case", () => {
    const rows = getLightRows(fixtures, parseLightNames("living room PLUG, Kitchen pendant, Kitchen"));
    expect(rows.map(({ lightId }) => lightId)).toEqual([plug.id, kitchen.id]);
  });

  it("shows each light's own state, with brightness only while it is on", () => {
    const off = { ...kitchen, on: { on: false } };
    const on = { ...kitchen, on: { on: true }, dimming: { ...kitchen.dimming!, brightness: 0.2 } };
    const [offRow] = getLightRows({ lights: [off] }, ["kitchen pendant"]);
    const [onRow] = getLightRows({ lights: [on] }, ["kitchen pendant"]);
    expect(offRow).toMatchObject({
      id: kitchen.id,
      lightId: kitchen.id,
      on: false,
      lightIds: [kitchen.id],
      onLightIds: [],
    });
    expect(getStateText(offRow)).toBe("Off");
    expect(onRow).toMatchObject({ on: true, brightness: 1, onLightIds: [kitchen.id] });
    expect(getStateText(onRow)).toBe("1%");
  });

  it("leaves out names that match no light", () => {
    expect(getLightRows(fixtures, ["no such light"])).toEqual([]);
  });
});

describe("switchLights", () => {
  const lightIds = ["1", "2", "3"];
  const room: GroupRow = { id: "a", name: "A", on: true, brightness: 40, lightIds, onLightIds: ["1"] };
  const light: GroupRow = {
    id: "1",
    name: "1",
    lightId: "1",
    on: true,
    brightness: 40,
    lightIds: ["1"],
    onLightIds: ["1"],
  };
  const off = { on: false, brightness: undefined, onLightIds: [] };

  it("turns every light of a group off", () => {
    expect(switchLights(room, lightIds, false)).toMatchObject(off);
  });

  it("keeps the brightness of a group that was on, and drops a guess for one that was off", () => {
    const on = switchLights(room, lightIds, true);
    expect(on).toMatchObject({ on: true, brightness: 40 });
    expect(on.onLightIds.toSorted()).toEqual(lightIds);
    expect(switchLights({ ...room, ...off }, lightIds, true)).toMatchObject({ on: true, brightness: undefined });
  });

  it("switches a light's own row with its room, so the next click sends the opposite state", () => {
    expect(switchLights(light, room.lightIds, false)).toMatchObject(off);
  });

  it("updates the room of a single light: off with its last light, on with its first", () => {
    expect(switchLights(room, ["1"], false)).toMatchObject(off);
    expect(switchLights({ ...room, onLightIds: ["1", "2"] }, ["1"], false)).toMatchObject({
      on: true,
      brightness: 40,
      onLightIds: ["2"],
    });
    expect(switchLights({ ...room, ...off }, ["2"], true)).toMatchObject({ on: true, onLightIds: ["2"] });
  });

  it("leaves a row without any of the lights alone", () => {
    expect(switchLights(room, ["4"], false)).toBe(room);
    const empty = { ...room, ...off, lightIds: [] };
    expect(switchLights(empty, lightIds, true)).toBe(empty);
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

  it("puts the named lights first and keeps 12 rows", async () => {
    await link();
    const names = parseLightNames("Office candle, Bedroom candle");
    const card = await loadCardData(undefined, names);
    expect(card).toEqual({
      status: "ok",
      rows: [...getLightRows(fixtures, names), ...getGroupRows(fixtures)].slice(0, 12),
    });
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

describe("one client per widget run", () => {
  it("is unauthorized when the bridge rejects the username on the kept session", async () => {
    const bridge = await link();
    await loadCardData();
    bridge.routes["GET /clip/v2/resource/room"] = (stream) => html(stream, 403);
    expect(await loadCardData()).toEqual({ status: "unauthorized" });
    expect(bridge.sessions).toHaveLength(1);
  });

  it("drops a client whose session closed before its first request, and connects again", async () => {
    const bridge = await link();
    vi.mocked(createHueClient).mockImplementationOnce(async (config: BridgeConfig) => {
      const { createHueClient: connect } =
        await vi.importActual<typeof import("../src/lib/hueBridge")>("../src/lib/hueBridge");
      const client = await connect(config);
      client.close();
      await vi.waitFor(() => expect(bridge.sessions[0].closed).toBe(true));
      return client;
    });
    expect(await loadCardData()).toEqual({ status: "unreachable" });
    expect(await loadCardData()).toEqual({ status: "ok", rows: getGroupRows(fixtures) });
    expect(bridge.sessions).toHaveLength(2);
  });

  it("shares one load between callers, so a slow bridge queues at most one load before a change", async () => {
    const bridge = await link();
    const slowRoute = bridge.routes["GET /clip/v2/resource/scene"];
    bridge.routes["GET /clip/v2/resource/scene"] = (stream, body, headers) =>
      setTimeout(() => slowRoute(stream, body, headers), 200);
    // Three polls give up at their deadline while the bridge is still answering the one load they share.
    expect(await Promise.all([loadCardData(50), loadCardData(50), loadCardData(50)])).toEqual(
      Array(3).fill({ status: "unreachable" }),
    );
    await setGroupOn(getGroupedLightId(fixtures.rooms[0])!, false);
    expect(gets(bridge, "/clip/v2/resource/room")).toBe(1);
    expect(bridge.requests.map(({ method }) => method)).toEqual([...Array(6).fill("GET"), "PUT"]);
  });
});

describe("runChange", () => {
  const row: GroupRow = {
    id: "a",
    name: "Office",
    groupedLightId: "g",
    on: true,
    lightIds: ["1", "2"],
    onLightIds: ["1", "2"],
  };

  // Stands in for useCachedPromise's mutate: applies the optimistic update, and rolls it back when the change fails.
  function setUp() {
    const events: string[] = [];
    const card: { data: CardData } = { data: { status: "ok", rows: [row] } };
    const mutate = vi.fn(
      async (
        update: Promise<unknown>,
        options: { optimisticUpdate: (data: CardData | undefined) => CardData; shouldRevalidateAfter: boolean },
      ) => {
        const previous = card.data;
        card.data = options.optimisticUpdate(card.data);
        events.push("optimistic");
        try {
          await update;
        } catch (error) {
          card.data = previous;
          events.push("rollback");
          throw error;
        }
      },
    );
    // Never settles, so runChange must not wait for it.
    const revalidate = vi.fn(() => {
      events.push("reload");
      return new Promise(() => {});
    });
    return { events, card, mutate, revalidate };
  }

  const toastTitle = async () => (await vi.mocked(showToast).mock.results[0].value).title;

  it("updates the card at once, reports success when the bridge answers, then reloads without waiting", async () => {
    const { events, card, mutate, revalidate } = setUp();
    const update = (r: GroupRow) => switchLights(r, r.lightIds, false);
    await runChange({ request: async () => [], update, onOrOff: "off", name: "Office", mutate, revalidate });
    expect(mutate.mock.calls[0][1].shouldRevalidateAfter).toBe(false);
    expect(card.data).toEqual({ status: "ok", rows: [switchLights(row, row.lightIds, false)] });
    expect(events).toEqual(["optimistic", "reload"]);
    expect(await toastTitle()).toBe("Turned off Office");
  });

  it("rolls back before it reloads when the bridge refuses", async () => {
    const { events, card, mutate, revalidate } = setUp();
    const request = async () => {
      throw new Error("Request to Hue Bridge timed out");
    };
    const update = (r: GroupRow) => switchLights(r, r.lightIds, false);
    await runChange({ request, update, onOrOff: "off", name: "Office", mutate, revalidate });
    expect(events).toEqual(["optimistic", "rollback", "reload"]);
    expect(card.data).toEqual({ status: "ok", rows: [row] });
    expect(await toastTitle()).toBe("Failed turning off Office");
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
    const [card, , joined] = await Promise.all([loadCardData(), setGroupOn(groupedLightId, false), loadCardData()]);
    expect(card.status).toBe("ok");
    // The second load joins the first.
    expect(joined).toBe(card);
    expect(bridge.maxInFlight).toBe(1);
    expect(bridge.sessions).toHaveLength(1);
    const methods = bridge.requests.map(({ method }) => method);
    expect(methods).toEqual([...Array(6).fill("GET"), "PUT"]);
  });

  it.each([true, false])("setLightOn(%s) sends exactly that state to the light", async (on) => {
    const bridge = await link();
    const [light] = fixtures.lights;
    await setLightOn(light.id, on);
    expect(puts(bridge)).toEqual([{ path: `/clip/v2/resource/light/${light.id}`, body: { on: { on } } }]);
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
