import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  showToast,
  Toast,
  Widget,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { createHueClient, loadBridgeConfig } from "../lib/hueBridge";
import HueClient, { UnauthorizedError } from "../lib/HueClient";
import type { Light } from "../lib/types";
import { byName } from "../helpers/collections";
import { logError } from "../helpers/errors";
import {
  getColorFromLight,
  getColorsFromGroup,
  getGroupedLightFromGroup,
  getLightsFromGroup,
} from "../helpers/hueResources";
import { getGroupedLightId, Resources } from "../helpers/tools";

// A card shows up to 12 items.
const MAX_ROWS = 12;
// While the card is on screen, picks up changes made elsewhere, like in the Hue app. Polls on the widget's one session
// also keep the bridge from closing it, which it does after 180 seconds without a request.
const VISIBLE_REFRESH_MS = 30_000;
// Connecting and each of a load's GETs time out after 5 seconds, so a bridge that answers slowly, or a load waiting
// behind other requests, could pass a widget run's 30 seconds. The card says it's unreachable well before.
export const LOAD_DEADLINE_MS = 20_000;

export type GroupRow = {
  id: string;
  name: string;
  // Set on a row for one light the widget's Lights preference names; clicking it switches the light.
  lightId?: string;
  groupedLightId?: string;
  on: boolean;
  brightness?: number;
  color?: string;
  lightIds: string[];
  onLightIds: string[];
};

export type CardData = { status: "ok"; rows: GroupRow[] } | { status: "notSetUp" | "unauthorized" | "unreachable" };

class NotSetUpError extends Error {}

// Rooms, then zones, each by name, as Control Groups lists them. State as the bridge aggregates it, like Control Groups.
export function getGroupRows({ rooms, zones, lights }: Pick<Resources, "rooms" | "zones" | "lights">): GroupRow[] {
  return [...rooms.toSorted(byName), ...zones.toSorted(byName)].slice(0, MAX_ROWS).map((group) => {
    const groupLights = getLightsFromGroup(lights, group);
    const groupedLight = getGroupedLightFromGroup(lights, group);
    const on = groupedLight?.on?.on ?? false;
    // A plug that is on next to dimmable lights that are off has no brightness to show.
    const isDimmedOn = groupLights.some((light) => light.on.on && light.dimming);
    return {
      id: group.id,
      name: group.metadata.name,
      groupedLightId: groupedLight?.id,
      on,
      brightness:
        isDimmedOn && groupedLight?.dimming ? Math.max(1, Math.round(groupedLight.dimming.brightness)) : undefined,
      color: getColorsFromGroup(lights, group)[0],
      lightIds: groupLights.map(({ id }) => id),
      onLightIds: groupLights.filter((light) => light.on.on).map(({ id }) => id),
    };
  });
}

// The Lights preference: light names separated by commas, matched case-insensitively on the whole trimmed name. A
// repeated name counts once, as each row's id must be unique.
export const parseLightNames = (value = "") => [
  ...new Set(
    value
      .split(",")
      .map((name) => name.trim().toLowerCase())
      .filter(Boolean),
  ),
];

// The named lights, in the preference's order. A name that matches no light is left out.
export function getLightRows({ lights }: Pick<Resources, "lights">, names: string[]): GroupRow[] {
  return names.flatMap((name) =>
    lights
      .filter((light) => light.metadata.name.trim().toLowerCase() === name)
      .map((light) => ({
        id: light.id,
        name: light.metadata.name,
        lightId: light.id,
        on: light.on.on,
        brightness: light.on.on && light.dimming ? Math.max(1, Math.round(light.dimming.brightness)) : undefined,
        color: getColorFromLight(light),
        lightIds: [light.id],
        onLightIds: light.on.on ? [light.id] : [],
      })),
  );
}

export function getStateText({ on, brightness, lightIds }: GroupRow): string {
  if (lightIds.length === 0) return "No lights";
  if (!on) return "Off";
  return brightness === undefined ? "On" : `${brightness}%`;
}

// The card until the next load: a light can be in a room, in zones and in its own row, so each row that holds one of the
// switched lights changes. A row keeps its brightness only while it stays on.
export function switchLights(row: GroupRow, lightIds: string[], on: boolean): GroupRow {
  const switched = row.lightIds.filter((id) => lightIds.includes(id));
  if (switched.length === 0) return row;
  const others = row.onLightIds.filter((id) => !switched.includes(id));
  const onLightIds = on ? [...others, ...switched] : others;
  const isOn = onLightIds.length > 0;
  return { ...row, on: isOn, onLightIds, brightness: isOn && row.on ? row.brightness : undefined };
}

// One session to the saved bridge while the widget runs, as each command run has one. It connects on first use, without
// looking for a bridge that moved (MeetHue's discovery allows one request per 15 minutes), and again after it drops.
let hueClient: HueClient | undefined;
// Loads and changes run one at a time, so a change never goes out while a load's GETs are in flight.
let queue: Promise<unknown> = Promise.resolve();

export function closeHueClient() {
  hueClient?.close();
  hueClient = undefined;
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task, task);
  queue = result.catch(() => {});
  return result;
}

// The last task in the queue, so a change still waiting goes out first.
export const closeHueClientWhenIdle = () => enqueue(async () => closeHueClient());

// A task that fails drops the client, so the next one connects again.
const withHueClient = <T,>(run: (client: HueClient) => Promise<T>) =>
  enqueue(async () => {
    let client = hueClient;
    if (client === undefined) {
      const bridgeConfig = await loadBridgeConfig().catch(() => undefined);
      if (bridgeConfig === undefined) throw new NotSetUpError("No Hue Bridge configured");
      const connected = await createHueClient(bridgeConfig);
      // Assigned first, so a session that already closed, for which onDisconnect calls back at once, is dropped.
      hueClient = client = connected;
      connected.onDisconnect(() => {
        if (hueClient === connected) hueClient = undefined;
      });
    }
    try {
      return await run(client);
    } catch (error) {
      closeHueClient();
      throw error;
    }
  });

// Polls and refreshes while a load is running share it, so a slow bridge never has more than one load waiting.
let pendingLoad: Promise<CardData> | undefined;

// Never throws, so the card shows a fixed empty state instead of an error.
export async function loadCardData(deadlineMs = LOAD_DEADLINE_MS, lightNames: string[] = []): Promise<CardData> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<CardData>((resolve) => {
    timer = setTimeout(() => resolve({ status: "unreachable" }), deadlineMs);
  });
  pendingLoad ??= withHueClient(async (client): Promise<CardData> => {
    const resources = await client.getResources();
    // The chosen lights come first, so a narrow card still shows them.
    return {
      status: "ok",
      rows: [...getLightRows(resources, lightNames), ...getGroupRows(resources)].slice(0, MAX_ROWS),
    };
  })
    .catch((error): CardData => {
      if (error instanceof NotSetUpError) return { status: "notSetUp" };
      logError(error);
      return { status: error instanceof UnauthorizedError ? "unauthorized" : "unreachable" };
    })
    .finally(() => (pendingLoad = undefined));
  try {
    return await Promise.race([pendingLoad, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

// Sends the state the action names, whatever the bridge reports now, to the group's grouped light, as Control Groups does.
export const setGroupOn = (groupedLightId: string, on: boolean) =>
  withHueClient((client) => client.updateGroupedLight({ id: groupedLightId }, { on: { on } }));

// updateLight reads only the light's id.
export const setLightOn = (lightId: string, on: boolean) =>
  withHueClient((client) => client.updateLight({ id: lightId } as Light, { on: { on } }));

// The bridge_home grouped light holds every light, as Control Group's allLights uses it.
export const turnOffAllLights = () =>
  withHueClient(async (client) => {
    const home = await client.getBridgeHome();
    const groupedLightId = home && getGroupedLightId(home);
    if (groupedLightId === undefined) throw new Error("The bridge reports no lights");
    return client.updateGroupedLight({ id: groupedLightId }, { on: { on: false } });
  });

type Mutate = (
  asyncUpdate: Promise<unknown>,
  options: { optimisticUpdate: (data: CardData | undefined) => CardData; shouldRevalidateAfter: boolean },
) => Promise<unknown>;

// Shows the change at once and undoes it if the bridge refuses. The toast reports the change as soon as the bridge
// answers, and the card loads again only after a rollback, which would otherwise overwrite the fresh load.
export async function runChange({
  request,
  update,
  onOrOff,
  name,
  mutate,
  revalidate,
}: {
  request: () => Promise<unknown>;
  update: (row: GroupRow) => GroupRow;
  onOrOff: "on" | "off";
  name: string;
  mutate: Mutate;
  revalidate: () => unknown;
}) {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Turning ${onOrOff} ${name}…` });
  try {
    await mutate(request(), {
      optimisticUpdate: (current) =>
        current?.status === "ok" ? { ...current, rows: current.rows.map(update) } : current!,
      shouldRevalidateAfter: false,
    });
    toast.style = Toast.Style.Success;
    toast.title = `Turned ${onOrOff} ${name}`;
  } catch (error) {
    logError(error);
    toast.style = Toast.Style.Failure;
    toast.title = `Failed turning ${onOrOff} ${name}`;
    toast.message = error instanceof Error ? error.message : undefined;
  }
  void revalidate();
}

const EMPTY_STATES = {
  ok: { title: "No rooms or zones", subtitle: "Add them in the Hue app" },
  notSetUp: { title: "Hue bridge not set up", subtitle: "Open Control Groups to link it" },
  unauthorized: { title: "Hue bridge not linked", subtitle: "Open Control Groups to link again" },
  unreachable: { title: "Hue bridge unreachable", subtitle: "Open Control Groups to reconnect" },
} as const;

const openControlGroups = () => launchCommand({ name: "controlGroups", type: LaunchType.UserInitiated });
const openControlLights = () => launchCommand({ name: "controlLights", type: LaunchType.UserInitiated });

export default function RoomsAndZones() {
  const preference: unknown = getPreferenceValues<Preferences.Widgets.RoomsAndZones>().lights;
  // A textfield without a default can read as something other than a string.
  const lights = typeof preference === "string" ? preference : "";
  // The default deadline; the preference's string is the argument, so the hook loads again when it changes.
  const { data, isLoading, revalidate, mutate } = useCachedPromise(
    (lights: string) => loadCardData(LOAD_DEADLINE_MS, parseLightNames(lights)),
    [lights],
  );

  useEffect(() => {
    const timer = setInterval(() => void revalidate(), VISIBLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  useEffect(() => () => void closeHueClientWhenIdle(), []);

  const run = (
    request: () => Promise<unknown>,
    update: (row: GroupRow) => GroupRow,
    onOrOff: "on" | "off",
    name: string,
  ) => runChange({ request, update, onOrOff, name, mutate, revalidate });

  const rows = data?.status === "ok" ? data.rows : [];
  const openAction = <Action title="Open Control Groups" icon={Icon.AppWindowGrid3x3} onAction={openControlGroups} />;
  const refreshAction = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />;

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {openAction}
          {data?.status === "ok" && rows.length > 0 && (
            <Action
              title="Turn All Lights off"
              icon={Icon.LightBulbOff}
              onAction={() =>
                run(turnOffAllLights, (row) => switchLights(row, row.lightIds, false), "off", "all lights")
              }
            />
          )}
          {refreshAction}
        </ActionPanel>
      }
    >
      <Widget.EmptyState {...EMPTY_STATES[data?.status ?? "ok"]} />
      {rows.map((row) => {
        const { groupedLightId, lightId } = row;
        const switchRowOf = (on: boolean) => (other: GroupRow) => switchLights(other, row.lightIds, on);
        if (lightId !== undefined) {
          const on = !row.on;
          return (
            <Widget.List.Item
              key={row.id}
              id={row.id}
              title={row.name}
              icon={{
                value: {
                  source: row.on ? Icon.LightBulb : Icon.LightBulbOff,
                  tintColor: row.on ? (row.color ?? Color.Yellow) : Color.SecondaryText,
                },
                tooltip: row.on ? "On" : "Off",
              }}
              accessories={[{ text: getStateText(row) }]}
              actions={
                <ActionPanel>
                  {/* First, so clicking the light switches it. */}
                  <Action
                    title={`Turn ${row.name} ${on ? "On" : "Off"}`}
                    icon={on ? Icon.LightBulb : Icon.LightBulbOff}
                    onAction={() => run(() => setLightOn(lightId, on), switchRowOf(on), on ? "on" : "off", row.name)}
                  />
                  <Action title="Open Control Lights" icon={Icon.LightBulb} onAction={openControlLights} />
                  {refreshAction}
                </ActionPanel>
              }
            />
          );
        }
        const switchActions =
          groupedLightId === undefined || row.lightIds.length === 0
            ? []
            : ([true, false] as const).map((on) => (
                <Action
                  key={String(on)}
                  title={`Turn ${row.name} ${on ? "On" : "Off"}`}
                  icon={on ? Icon.LightBulb : Icon.LightBulbOff}
                  onAction={() =>
                    run(() => setGroupOn(groupedLightId, on), switchRowOf(on), on ? "on" : "off", row.name)
                  }
                />
              ));
        const partly = row.on && row.onLightIds.length < row.lightIds.length;
        return (
          <Widget.List.Item
            key={row.id}
            id={row.id}
            title={row.name}
            subtitle={partly ? `${row.onLightIds.length} of ${row.lightIds.length} on` : undefined}
            icon={{
              value: {
                source: row.on ? Icon.LightBulb : Icon.LightBulbOff,
                tintColor: row.on ? (row.color ?? Color.Yellow) : Color.SecondaryText,
              },
              tooltip: row.on ? "On" : "Off",
            }}
            accessories={[{ text: getStateText(row) }]}
            actions={
              <ActionPanel>
                {openAction}
                {/* The action that changes the state comes first. */}
                {row.on ? switchActions.reverse() : switchActions}
                {refreshAction}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
