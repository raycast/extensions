import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";
import {
  formatNumber,
  setAirConditioner,
  setZone,
  type AcState,
  type SetAirconRequest,
  type ZoneState,
} from "@oscartbeaumont/airtouch";
import { errorMessage, runControlAction } from "../lib/actions";
import { getConfig, getDefaultAcId } from "../lib/config";
import {
  acIcon,
  clampTemperature,
  formatFanSpeed,
  formatMode,
  formatTemperatureShort,
} from "../lib/format";
import {
  resolveRoomIcons,
  roomIconsStorageKey,
  type RoomIconOverrides,
} from "../lib/room-icons";
import { useAirTouchState } from "../lib/state";
import { setpointRangeForTarget } from "../lib/temperature";

const BLANK_LABEL = "\u00a0";
const RING_RADIUS = 10;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function openStatus() {
  return launchCommand({ name: "status", type: LaunchType.UserInitiated });
}

function openZones() {
  return launchCommand({ name: "zones", type: LaunchType.UserInitiated });
}

function openRoomIcons() {
  return launchCommand({ name: "room-icons", type: LaunchType.UserInitiated });
}

function zoneColor(zone: ZoneState): string {
  if (!zone.on) return "#6b7280";
  if (zone.spillActive) return "#f59e0b";
  return "#4ade80";
}

function zoneTooltip(zone: ZoneState): string {
  const parts = [zone.name, zone.on ? "On" : "Off", `${zone.damper}% damper`];
  if (zone.spillActive) parts.push("spill active");
  if (zone.supportsTurbo) parts.push("turbo capable");
  return parts.join(" · ");
}

function ringIconSource(zone: ZoneState, logo: string): string {
  const fraction = Math.max(0, Math.min(1, zone.damper / 100));
  const dash = `${(fraction * RING_CIRCUMFERENCE).toFixed(2)} ${RING_CIRCUMFERENCE.toFixed(2)}`;
  const color = zoneColor(zone);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">` +
    `<circle cx="12" cy="12" r="${RING_RADIUS}" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="3"/>` +
    `<circle cx="12" cy="12" r="${RING_RADIUS}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-dasharray="${dash}" transform="rotate(-90 12 12)"/>` +
    `<text x="12" y="16" font-size="11" text-anchor="middle" fill="#f5f5f7" opacity="${zone.on ? 1 : 0.55}">${logo}</text>` +
    "</svg>";
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

function chunkZones(zones: ZoneState[]): ZoneState[][] {
  const groups: ZoneState[][] = [];
  for (let i = 0; i < zones.length; i += 3) {
    groups.push(zones.slice(i, i + 3));
  }
  return groups;
}

interface ThermostatSelection {
  ac?: AcState;
  error?: string;
}

function pickThermostat(acs: AcState[]): ThermostatSelection {
  if (acs.length === 0) return {};
  let defaultId: number;
  try {
    defaultId = getDefaultAcId();
  } catch (error) {
    return { error: errorMessage(error) };
  }
  const ac = acs.find((candidate) => candidate.id === defaultId);
  if (!ac) {
    return {
      error: `Configured AC unit (ID ${defaultId}) was not reported by the console.`,
    };
  }
  return { ac };
}

type AcRequest = Omit<SetAirconRequest, "acId">;

export default function AirTouchRoomsWidget() {
  const { data, isLoading, error, revalidate } = useAirTouchState();
  const { value: iconOverrides } = useLocalStorage<RoomIconOverrides>(
    roomIconsStorageKey(),
    {},
  );
  const zones = data?.zones ?? [];
  const thermostatSelection = pickThermostat(data?.acs ?? []);
  const thermostat = thermostatSelection.ac;
  const thermostatError = thermostatSelection.error;
  const roomIcons = resolveRoomIcons(zones, iconOverrides ?? {});
  const roomGroups = chunkZones(zones);

  const toggleZone = async (zone: ZoneState) => {
    const power = zone.on ? "off" : "on";
    const result = await runControlAction(
      `${power === "on" ? "Opening" : "Closing"} ${zone.name}…`,
      () => setZone(getConfig, { zone: zone.id, power }),
      (outcome) =>
        `${outcome.zone.name} ${power === "on" ? "opened" : "closed"}`,
    );
    if (result) await revalidate();
  };

  const runAc = async (
    ac: AcState,
    pendingTitle: string,
    request: AcRequest,
    successTitle: (result: AcState) => string,
  ) => {
    const result = await runControlAction(
      pendingTitle,
      () => setAirConditioner(getConfig, { acId: ac.id, ...request }),
      (outcome) => successTitle(outcome.ac),
    );
    if (result) await revalidate();
  };

  const togglePower = (ac: AcState) =>
    runAc(
      ac,
      ac.on ? "Turning off…" : "Turning on…",
      { power: ac.on ? "off" : "on" },
      () => `Air conditioner turned ${ac.on ? "off" : "on"}`,
    );

  const setSetpoint = (ac: AcState, setpoint: number) =>
    runAc(
      ac,
      "Updating temperature…",
      { setpoint },
      (updated) =>
        `Temperature set to ${formatTemperatureShort(updated.setpoint)}`,
    );

  const thermostatItem = (() => {
    if (thermostatError) {
      return (
        <Widget.List.Item
          key="thermostat-error"
          id="thermostat-error"
          title="Air conditioner unavailable"
          subtitle={thermostatError}
          icon={Icon.Warning}
          actions={
            <ActionPanel>
              <Action
                title="Open AirTouch"
                icon={Icon.AppWindowList}
                onAction={() => openStatus()}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      );
    }
    if (!thermostat) return null;
    const ac = thermostat;
    const range = ac.capabilitiesKnown ? setpointRangeForTarget(ac) : null;
    const current = ac.setpoint;
    const warmer =
      range && current !== null ? clampTemperature(current + 0.5, range) : null;
    const cooler =
      range && current !== null ? clampTemperature(current - 0.5, range) : null;
    const title =
      current !== null ? `Target ${formatNumber(current)}°` : "Air conditioner";
    const subtitle = `${ac.name} · ${ac.on ? "On" : "Off"} · ${formatMode(ac.mode)} · Fan ${formatFanSpeed(ac.fanSpeed)}`;
    const accessories: Widget.Accessory[] = [];
    if (ac.temperature !== null) {
      accessories.push({
        text: `${formatTemperatureShort(ac.temperature)} room`,
        icon: Icon.Temperature,
        tooltip: `Room temperature ${formatTemperatureShort(ac.temperature)}C`,
      });
    }

    return (
      <Widget.List.Item
        key="thermostat"
        id="thermostat"
        title={title}
        subtitle={subtitle}
        icon={{
          value: acIcon(ac),
          tooltip: `AC ${ac.id} "${ac.name}" · ${subtitle}`,
        }}
        accessories={accessories}
        actions={
          <ActionPanel>
            <Action
              title="Open AirTouch"
              icon={Icon.AppWindowList}
              onAction={() => openStatus()}
            />
            <Action
              title={ac.on ? "Turn off" : "Turn on"}
              icon={Icon.Power}
              onAction={() => togglePower(ac)}
            />
            <Action
              title="Set Temperature…"
              icon={Icon.Temperature}
              onAction={() =>
                launchCommand({
                  name: "temperature",
                  type: LaunchType.UserInitiated,
                  context: { acId: ac.id },
                })
              }
            />
            {warmer !== null && current !== null && warmer !== current ? (
              <Action
                title="Warmer"
                icon={Icon.ArrowUp}
                onAction={() => setSetpoint(ac, warmer)}
              />
            ) : null}
            {cooler !== null && current !== null && cooler !== current ? (
              <Action
                title="Cooler"
                icon={Icon.ArrowDown}
                onAction={() => setSetpoint(ac, cooler)}
              />
            ) : null}
            <Action
              title="Customize Room Icons…"
              icon={Icon.Emoji}
              onAction={() => openRoomIcons()}
            />
          </ActionPanel>
        }
      />
    );
  })();

  const roomGroupItems = roomGroups.map((group) => {
    const [lead, ...rest] = group;
    if (!lead) return null;
    const groupId = `zone-group-${group.map((zone) => zone.id).join("-")}`;
    return (
      <Widget.List.Item
        key={groupId}
        id={groupId}
        title={BLANK_LABEL}
        icon={{
          value: {
            source: ringIconSource(lead, roomIcons.get(lead.id) ?? "🏠"),
          },
          tooltip: zoneTooltip(lead),
        }}
        accessories={rest.map((zone) => ({
          icon: {
            source: ringIconSource(zone, roomIcons.get(zone.id) ?? "🏠"),
          },
          tooltip: zoneTooltip(zone),
        }))}
        actions={
          <ActionPanel>
            <Action
              title="Open AirTouch"
              icon={Icon.AppWindowList}
              onAction={() => openStatus()}
            />
            {group.map((zone) => (
              <Action
                key={zone.id}
                title={
                  zone.on ? `Turn ${zone.name} off` : `Turn ${zone.name} on`
                }
                icon={Icon.Power}
                onAction={() => toggleZone(zone)}
              />
            ))}
            <Action
              title="Open Zone Controls"
              icon={Icon.House}
              onAction={() => openZones()}
            />
            <Action
              title="Customize Room Icons…"
              icon={Icon.Emoji}
              onAction={() => openRoomIcons()}
            />
          </ActionPanel>
        }
      />
    );
  });

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="Open AirTouch"
            icon={Icon.AppWindowList}
            onAction={() => openStatus()}
          />
          <Action
            title="Open Zone Controls"
            icon={Icon.House}
            onAction={() => openZones()}
          />
          <Action
            title="Customize Room Icons…"
            icon={Icon.Emoji}
            onAction={() => openRoomIcons()}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't reach AirTouch" : "No rooms reported"}
        subtitle={
          error
            ? errorMessage(error)
            : "Check the console is connected on the local network"
        }
      />
      {!error ? thermostatItem : null}
      {!error ? roomGroupItems : null}
    </Widget.List>
  );
}
