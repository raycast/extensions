import {
  Color,
  Icon,
  LaunchType,
  MenuBarExtra,
  openExtensionPreferences,
} from "@raycast/api";
import { useState } from "react";
import {
  setAirConditioner,
  setZone,
  type AcSetMode,
  type AcState,
  type FanSpeed,
  type SetAirconRequest,
  type SetAirconResult,
  type SetZoneRequest,
  type SetZoneResult,
  type ZoneState,
} from "@oscartbeaumont/airtouch";
import {
  errorMessage,
  launchCommandWithHud,
  runControlAction,
  toError,
} from "./lib/actions";
import { getConfig, getDefaultAcId } from "./lib/config";
import {
  acIcon,
  acSummary,
  clampTemperature,
  formatDriverName,
  formatFanSpeed,
  formatMode,
  formatTemperature,
  formatTemperatureShort,
  modeIcon,
  zoneIcon,
} from "./lib/format";
import { useAirTouchState } from "./lib/state";
import { setpointRangeForTarget } from "./lib/temperature";

type AcRequest = Omit<SetAirconRequest, "acId">;
type ZoneRequest = Omit<SetZoneRequest, "zone">;

interface AcMenuItemsProps {
  ac: AcState;
  setBusy: (busy: boolean) => void;
  revalidate: () => void | Promise<void>;
}

function AcMenuItems({ ac, setBusy, revalidate }: AcMenuItemsProps) {
  const usableRange = ac.capabilitiesKnown ? setpointRangeForTarget(ac) : null;
  const currentSetpoint = ac.setpoint;
  const warmer =
    usableRange && currentSetpoint !== null
      ? clampTemperature(currentSetpoint + 0.5, usableRange)
      : null;
  const cooler =
    usableRange && currentSetpoint !== null
      ? clampTemperature(currentSetpoint - 0.5, usableRange)
      : null;

  const runAc = async (
    pendingTitle: string,
    request: AcRequest,
    successTitle: (result: SetAirconResult) => string,
  ) => {
    setBusy(true);
    try {
      const result = await runControlAction(
        pendingTitle,
        () => setAirConditioner(getConfig, { acId: ac.id, ...request }),
        successTitle,
        { feedback: "hud" },
      );
      if (result) await revalidate();
    } finally {
      setBusy(false);
    }
  };

  const setMode = (mode: AcSetMode) =>
    runAc(
      `Setting mode to ${formatMode(mode)}…`,
      { mode },
      (result) => `${result.ac.name} mode set to ${formatMode(result.ac.mode)}`,
    );

  const setFanSpeed = (fanSpeed: FanSpeed) =>
    runAc(
      `Setting fan speed to ${formatFanSpeed(fanSpeed)}…`,
      { fanSpeed },
      (result) =>
        `${result.ac.name} fan set to ${formatFanSpeed(result.ac.fanSpeed)}`,
    );

  const setSetpoint = (setpoint: number) =>
    runAc(
      "Updating temperature…",
      { setpoint },
      (result) =>
        `${result.ac.name} set to ${formatTemperature(result.ac.setpoint)}`,
    );

  const currentMatchesMode = (mode: AcSetMode) =>
    ac.mode === mode ||
    (mode === "auto" && (ac.mode === "auto_heat" || ac.mode === "auto_cool"));

  return (
    <>
      <MenuBarExtra.Item
        title={`${ac.on ? "On" : "Off"} · ${formatMode(ac.mode)} · Target ${formatTemperature(ac.setpoint)} · Room ${formatTemperature(ac.temperature)}`}
      />
      <MenuBarExtra.Item
        title={ac.on ? "Turn Off" : "Turn On"}
        icon={Icon.Power}
        onAction={() =>
          runAc(
            ac.on ? "Turning off…" : "Turning on…",
            { power: ac.on ? "off" : "on" },
            (result) => `${result.ac.name} turned ${ac.on ? "off" : "on"}`,
          )
        }
      />
      <MenuBarExtra.Submenu title="Temperature" icon={Icon.Temperature}>
        {usableRange &&
        currentSetpoint !== null &&
        warmer !== null &&
        cooler !== null ? (
          <>
            {warmer !== currentSetpoint ? (
              <MenuBarExtra.Item
                title="Warmer"
                subtitle={`+0.5°C → ${formatTemperature(warmer)}`}
                icon={Icon.ArrowUp}
                onAction={() => setSetpoint(warmer)}
              />
            ) : (
              <MenuBarExtra.Item
                title="Warmer"
                subtitle={`At maximum (${usableRange.max}°C)`}
                icon={Icon.ArrowUp}
              />
            )}
            {cooler !== currentSetpoint ? (
              <MenuBarExtra.Item
                title="Cooler"
                subtitle={`−0.5°C → ${formatTemperature(cooler)}`}
                icon={Icon.ArrowDown}
                onAction={() => setSetpoint(cooler)}
              />
            ) : (
              <MenuBarExtra.Item
                title="Cooler"
                subtitle={`At minimum (${usableRange.min}°C)`}
                icon={Icon.ArrowDown}
              />
            )}
            {[18, 20, 22, 24, 26]
              .filter(
                (value) =>
                  value >= usableRange.min &&
                  value <= usableRange.max &&
                  value !== currentSetpoint,
              )
              .map((value) => (
                <MenuBarExtra.Item
                  key={value}
                  title={`Set ${value}°C`}
                  icon={Icon.Temperature}
                  onAction={() => setSetpoint(value)}
                />
              ))}
            <MenuBarExtra.Item
              title="Set Exact Temperature…"
              icon={Icon.Pencil}
              onAction={() =>
                launchCommandWithHud({
                  name: "temperature",
                  type: LaunchType.UserInitiated,
                  context: { acId: ac.id },
                })
              }
            />
          </>
        ) : (
          <MenuBarExtra.Item
            title="Temperature unavailable"
            subtitle={
              ac.capabilitiesKnown
                ? "The console did not report a usable setpoint range"
                : "Capabilities were not reported"
            }
          />
        )}
      </MenuBarExtra.Submenu>
      <MenuBarExtra.Submenu
        title={`Mode: ${formatMode(ac.mode)}`}
        icon={modeIcon(ac.mode)}
      >
        {ac.capabilitiesKnown && ac.supportedModes.length > 0 ? (
          ac.supportedModes.map((mode) => (
            <MenuBarExtra.Item
              key={mode}
              title={formatMode(mode)}
              subtitle={currentMatchesMode(mode) ? "Current" : undefined}
              icon={
                currentMatchesMode(mode)
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : modeIcon(mode)
              }
              onAction={() => setMode(mode)}
            />
          ))
        ) : (
          <MenuBarExtra.Item title="Capabilities unavailable" />
        )}
      </MenuBarExtra.Submenu>
      <MenuBarExtra.Submenu
        title={`Fan: ${formatFanSpeed(ac.fanSpeed)}`}
        icon={Icon.Wind}
      >
        {ac.capabilitiesKnown && ac.supportedFanSpeeds.length > 0 ? (
          ac.supportedFanSpeeds.map((fanSpeed) => (
            <MenuBarExtra.Item
              key={fanSpeed}
              title={formatFanSpeed(fanSpeed)}
              subtitle={ac.fanSpeed === fanSpeed ? "Current" : undefined}
              icon={
                ac.fanSpeed === fanSpeed
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : Icon.Wind
              }
              onAction={() => setFanSpeed(fanSpeed)}
            />
          ))
        ) : (
          <MenuBarExtra.Item title="Capabilities unavailable" />
        )}
      </MenuBarExtra.Submenu>
    </>
  );
}

export default function Command() {
  const { data, isLoading, error, revalidate } = useAirTouchState();
  const [busy, setBusy] = useState(false);
  const acs = data?.acs ?? [];
  const zones = data?.zones ?? [];
  let preferredAcId: number | undefined;
  let preferenceError: Error | undefined;
  try {
    preferredAcId = getDefaultAcId();
  } catch (error) {
    preferenceError = toError(error);
  }
  const preferredAc =
    preferredAcId === undefined
      ? undefined
      : acs.find((candidate) => candidate.id === preferredAcId);

  const runZone = async (
    zone: ZoneState,
    pendingTitle: string,
    request: ZoneRequest,
    successTitle: (result: SetZoneResult) => string,
  ) => {
    setBusy(true);
    try {
      const result = await runControlAction(
        pendingTitle,
        () => setZone(getConfig, { zone: zone.id, ...request }),
        successTitle,
        { feedback: "hud" },
      );
      if (result) await revalidate();
    } finally {
      setBusy(false);
    }
  };

  const duplicateZoneNames = new Set<string>();
  const seenZoneNames = new Set<string>();
  for (const zone of zones) {
    if (seenZoneNames.has(zone.name)) duplicateZoneNames.add(zone.name);
    seenZoneNames.add(zone.name);
  }
  const zoneTitle = (zone: ZoneState) =>
    duplicateZoneNames.has(zone.name)
      ? `${zone.name} #${zone.id} · ${zone.on ? "On" : "Off"} · ${zone.damper}%`
      : `${zone.name} · ${zone.on ? "On" : "Off"} · ${zone.damper}%`;

  if (preferenceError) {
    return (
      <MenuBarExtra
        icon={Icon.Warning}
        title="AirTouch"
        tooltip={preferenceError.message}
        isLoading={isLoading || busy}
      >
        <MenuBarExtra.Item
          title="Invalid preference"
          subtitle={preferenceError.message}
        />
        <MenuBarExtra.Item
          title="Open Status"
          icon={Icon.AppWindowList}
          onAction={() =>
            launchCommandWithHud({
              name: "status",
              type: LaunchType.UserInitiated,
            })
          }
        />
        <MenuBarExtra.Item
          title="Preferences…"
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
      </MenuBarExtra>
    );
  }

  if (error && !data) {
    return (
      <MenuBarExtra
        icon={Icon.Warning}
        title="AirTouch"
        tooltip={errorMessage(error)}
        isLoading={isLoading || busy}
      >
        <MenuBarExtra.Item
          title="Could not reach console"
          subtitle={errorMessage(error)}
        />
        <MenuBarExtra.Item
          title="Retry"
          icon={Icon.ArrowClockwise}
          onAction={revalidate}
        />
        <MenuBarExtra.Item
          title="Preferences…"
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
      </MenuBarExtra>
    );
  }

  if (!preferredAc) {
    const hasReportedUnits = acs.length > 0 && preferredAcId !== undefined;
    return (
      <MenuBarExtra
        icon={hasReportedUnits ? Icon.Warning : Icon.Temperature}
        title="AirTouch"
        isLoading={isLoading || busy}
      >
        {hasReportedUnits ? (
          <>
            <MenuBarExtra.Item
              title={`AC unit ${preferredAcId} is not reported`}
              subtitle={`Reported units: ${acs
                .map((unit) => `${unit.name} (ID ${unit.id})`)
                .join(", ")}`}
            />
            <MenuBarExtra.Item
              title="Open Status"
              icon={Icon.AppWindowList}
              onAction={() =>
                launchCommandWithHud({
                  name: "status",
                  type: LaunchType.UserInitiated,
                })
              }
            />
          </>
        ) : (
          <MenuBarExtra.Item title="No AC units reported" />
        )}
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          onAction={revalidate}
        />
        <MenuBarExtra.Item
          title="Preferences…"
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
      </MenuBarExtra>
    );
  }

  const title = preferredAc.on
    ? preferredAc.setpoint !== null
      ? formatTemperatureShort(preferredAc.setpoint)
      : "On"
    : "Off";

  return (
    <MenuBarExtra
      icon={acIcon(preferredAc)}
      title={title}
      tooltip={`${data ? formatDriverName(data.driver, data.driverName) : "AirTouch"} · ${acSummary(preferredAc)}`}
      isLoading={isLoading || busy}
    >
      {error ? (
        <MenuBarExtra.Item
          title="Last refresh failed"
          subtitle={errorMessage(error)}
        />
      ) : null}
      {acs.length > 1 ? (
        <MenuBarExtra.Section title="Air Conditioner">
          {acs.map((ac) => (
            <MenuBarExtra.Submenu key={ac.id} title={ac.name} icon={acIcon(ac)}>
              <AcMenuItems ac={ac} setBusy={setBusy} revalidate={revalidate} />
            </MenuBarExtra.Submenu>
          ))}
        </MenuBarExtra.Section>
      ) : (
        <AcMenuItems
          ac={preferredAc}
          setBusy={setBusy}
          revalidate={revalidate}
        />
      )}
      {zones.length > 0 ? (
        <MenuBarExtra.Section title="Zones">
          {zones.map((zone) => (
            <MenuBarExtra.Submenu
              key={zone.id}
              title={zoneTitle(zone)}
              icon={zoneIcon(zone)}
            >
              <MenuBarExtra.Item
                title={zone.on ? "Turn Zone Off" : "Turn Zone On"}
                icon={Icon.Power}
                onAction={() =>
                  runZone(
                    zone,
                    zone.on ? `Closing ${zone.name}…` : `Opening ${zone.name}…`,
                    { power: zone.on ? "off" : "on" },
                    (result) =>
                      `${result.zone.name} ${zone.on ? "closed" : "opened"}`,
                  )
                }
              />
              {[0, 25, 50, 75, 100].map((percent) => (
                <MenuBarExtra.Item
                  key={percent}
                  title={
                    percent === 0
                      ? "Damper 0% (Closed)"
                      : percent === 100
                        ? "Damper 100% (Open)"
                        : `Damper ${percent}%`
                  }
                  subtitle={zone.damper === percent ? "Current" : undefined}
                  icon={
                    zone.damper === percent
                      ? { source: Icon.CheckCircle, tintColor: Color.Green }
                      : Icon.SettingsSlider
                  }
                  onAction={() =>
                    runZone(
                      zone,
                      `Setting ${zone.name} damper…`,
                      { damper: percent },
                      (result) =>
                        `${result.zone.name} damper set to ${percent}%`,
                    )
                  }
                />
              ))}
            </MenuBarExtra.Submenu>
          ))}
          <MenuBarExtra.Item
            title="Manage Zones…"
            icon={Icon.House}
            onAction={() =>
              launchCommandWithHud({
                name: "zones",
                type: LaunchType.UserInitiated,
              })
            }
          />
        </MenuBarExtra.Section>
      ) : null}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Open Status"
          icon={Icon.AppWindowList}
          onAction={() =>
            launchCommandWithHud({
              name: "status",
              type: LaunchType.UserInitiated,
            })
          }
        />
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          onAction={revalidate}
        />
        <MenuBarExtra.Item
          title="Preferences…"
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
