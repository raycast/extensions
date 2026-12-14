import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, showToast, Toast, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { createHueClient, loadBridgeConfig } from "../lib/hueBridge";
import HueClient, { UnauthorizedError } from "../lib/HueClient";
import { byName } from "../helpers/collections";
import { logError } from "../helpers/errors";
import { getColorsFromGroup, getGroupedLightFromGroup, getLightsFromGroup } from "../helpers/hueResources";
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
  groupedLightId?: string;
  on: boolean;
  brightness?: number;
  color?: string;
  lightCount: number;
  lightsOn: number;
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
      lightCount: groupLights.length,
      lightsOn: groupLights.filter((light) => light.on.on).length,
    };
  });
}

export function getStateText({ on, brightness, lightCount }: GroupRow): string {
  if (lightCount === 0) return "No lights";
  if (!on) return "Off";
  return brightness === undefined ? "On" : `${brightness}%`;
}

// The card until the next load: a group turned on keeps its brightness only if it was already on.
export const switchRow = (row: GroupRow, on: boolean): GroupRow =>
  row.lightCount === 0
    ? row
    : { ...row, on, lightsOn: on ? row.lightCount : 0, brightness: on && row.on ? row.brightness : undefined };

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

async function attempt<T>(run: (client: HueClient) => Promise<T>): Promise<T> {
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
    // The next attempt connects again.
    closeHueClient();
    throw error;
  }
}

// A session kept from an earlier task may have died silently, after sleep or a network change, so a task that fails on
// one runs once more on a new session. Changes name the state they set, so sending one twice is safe. A rejected
// username isn't retried.
const withHueClient = <T,>(run: (client: HueClient) => Promise<T>) =>
  enqueue(async () => {
    const isReused = hueClient !== undefined;
    try {
      return await attempt(run);
    } catch (error) {
      if (!isReused || error instanceof UnauthorizedError) throw error;
      return attempt(run);
    }
  });

// Polls and refreshes while a load is running share it, so a slow bridge never has more than one load waiting.
let pendingLoad: Promise<CardData> | undefined;

// Never throws, so the card shows a fixed empty state instead of an error.
export async function loadCardData(deadlineMs = LOAD_DEADLINE_MS): Promise<CardData> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<CardData>((resolve) => {
    timer = setTimeout(() => resolve({ status: "unreachable" }), deadlineMs);
  });
  pendingLoad ??= withHueClient(async (client): Promise<CardData> => ({
    status: "ok",
    rows: getGroupRows(await client.getResources()),
  }))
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

export default function RoomsAndZones() {
  // loadCardData's argument is the deadline, so the hook passes none.
  const { data, isLoading, revalidate, mutate } = useCachedPromise(() => loadCardData(), []);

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
              // Matches Control Groups' "Turn <Room> Off"; the rule lowercases "off" in every phrasing.
              // eslint-disable-next-line @raycast/prefer-title-case
              title="Turn All Lights Off"
              icon={Icon.LightBulbOff}
              onAction={() => run(turnOffAllLights, (row) => switchRow(row, false), "off", "all lights")}
            />
          )}
          {refreshAction}
        </ActionPanel>
      }
    >
      <Widget.EmptyState {...EMPTY_STATES[data?.status ?? "ok"]} />
      {rows.map((row) => {
        const { groupedLightId } = row;
        const switchActions =
          groupedLightId === undefined || row.lightCount === 0
            ? []
            : ([true, false] as const).map((on) => (
                <Action
                  key={String(on)}
                  title={`Turn ${row.name} ${on ? "On" : "Off"}`}
                  icon={on ? Icon.LightBulb : Icon.LightBulbOff}
                  onAction={() =>
                    run(
                      () => setGroupOn(groupedLightId, on),
                      (other) => (other.id === row.id ? switchRow(other, on) : other),
                      on ? "on" : "off",
                      row.name,
                    )
                  }
                />
              ));
        const partly = row.on && row.lightsOn < row.lightCount;
        return (
          <Widget.List.Item
            key={row.id}
            id={row.id}
            title={row.name}
            subtitle={partly ? `${row.lightsOn} of ${row.lightCount} on` : undefined}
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
