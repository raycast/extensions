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
// While the card is on screen, picks up changes made elsewhere, like in the Hue app.
const VISIBLE_REFRESH_MS = 30_000;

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
    return {
      id: group.id,
      name: group.metadata.name,
      groupedLightId: groupedLight?.id,
      on,
      brightness: on && groupedLight?.dimming ? Math.max(1, Math.round(groupedLight.dimming.brightness)) : undefined,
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

// Only the saved bridge, without looking for one that moved: MeetHue's discovery allows one request per 15 minutes, and
// every connection and request times out after 5 seconds, so a run stays well within a widget's 30 seconds.
async function withSavedBridge<T>(run: (hueClient: HueClient) => Promise<T>): Promise<T> {
  const bridgeConfig = await loadBridgeConfig().catch(() => undefined);
  if (bridgeConfig === undefined) throw new NotSetUpError("No Hue Bridge configured");
  const hueClient = await createHueClient(bridgeConfig);
  try {
    return await run(hueClient);
  } finally {
    hueClient.close();
  }
}

// Never throws, so the card shows a fixed empty state instead of an error.
export async function loadCardData(): Promise<CardData> {
  try {
    return await withSavedBridge(async (hueClient) => ({
      status: "ok",
      rows: getGroupRows(await hueClient.getResources()),
    }));
  } catch (error) {
    if (error instanceof NotSetUpError) return { status: "notSetUp" };
    logError(error);
    return { status: error instanceof UnauthorizedError ? "unauthorized" : "unreachable" };
  }
}

// Sends the state the action names, whatever the bridge reports now, to the group's grouped light, as Control Groups does.
export const setGroupOn = (groupedLightId: string, on: boolean) =>
  withSavedBridge((hueClient) => hueClient.updateGroupedLight({ id: groupedLightId }, { on: { on } }));

// The bridge_home grouped light holds every light, as Control Group's allLights uses it.
export const turnOffAllLights = () =>
  withSavedBridge(async (hueClient) => {
    const groupedLightId = getGroupedLightId(await hueClient.getBridgeHome());
    if (groupedLightId === undefined) throw new Error("The bridge has no lights");
    return hueClient.updateGroupedLight({ id: groupedLightId }, { on: { on: false } });
  });

const EMPTY_STATES = {
  ok: { title: "No rooms or zones", subtitle: "Add them in the Hue app" },
  notSetUp: { title: "Hue bridge not set up", subtitle: "Open Control Groups to link it" },
  unauthorized: { title: "Hue bridge not linked", subtitle: "Open Control Groups to link again" },
  unreachable: { title: "Hue bridge unreachable", subtitle: "Open Control Groups to reconnect" },
} as const;

const openControlGroups = () => launchCommand({ name: "controlGroups", type: LaunchType.UserInitiated });

export default function RoomsAndZones() {
  const { data, isLoading, revalidate } = useCachedPromise(loadCardData, [], { keepPreviousData: true });

  useEffect(() => {
    const timer = setInterval(() => void revalidate(), VISIBLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  async function run(change: () => Promise<unknown>, onOrOff: "on" | "off", name: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Turning ${onOrOff} ${name}…` });
    try {
      await change();
      toast.style = Toast.Style.Success;
      toast.title = `Turned ${onOrOff} ${name}`;
    } catch (error) {
      logError(error);
      toast.style = Toast.Style.Failure;
      toast.title = `Failed turning ${onOrOff} ${name}`;
      toast.message = error instanceof Error ? error.message : undefined;
    }
    revalidate();
  }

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
              title="Turn All Lights Off"
              icon={Icon.LightBulbOff}
              onAction={() => run(turnOffAllLights, "off", "all lights")}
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
            : (["on", "off"] as const).map((onOrOff) => (
                <Action
                  key={onOrOff}
                  title={`Turn ${row.name} ${onOrOff === "on" ? "On" : "Off"}`}
                  icon={onOrOff === "on" ? Icon.LightBulb : Icon.LightBulbOff}
                  onAction={() => run(() => setGroupOn(groupedLightId, onOrOff === "on"), onOrOff, row.name)}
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
