import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import {
  formatNumber,
  setAirConditioner,
  type AcState,
  type SetAirconRequest,
} from "@oscartbeaumont/airtouch";
import { errorMessage, runControlAction } from "../lib/actions";
import { getConfig } from "../lib/config";
import {
  acIcon,
  clampTemperature,
  formatFanSpeed,
  formatMode,
  formatTemperature,
} from "../lib/format";
import { useAirTouchState } from "../lib/state";
import { setpointRangeForTarget } from "../lib/temperature";

type AcRequest = Omit<SetAirconRequest, "acId">;

function openStatus() {
  return launchCommand({ name: "status", type: LaunchType.UserInitiated });
}

export default function AirTouchStatusWidget() {
  const { data, isLoading, error, revalidate } = useAirTouchState();
  const acs = data?.acs ?? [];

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
      (updated) => `Temperature set to ${formatTemperature(updated.setpoint)}`,
    );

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
      {error ? (
        <Widget.EmptyState
          title="Couldn't reach AirTouch"
          subtitle={errorMessage(error)}
        />
      ) : (
        <Widget.EmptyState
          title="No AirTouch state reported"
          subtitle="Check the console is connected on the local network"
        />
      )}
      {!error
        ? acs.map((ac) => {
            const range = ac.capabilitiesKnown
              ? setpointRangeForTarget(ac)
              : null;
            const current = ac.setpoint;
            const warmer =
              range && current !== null
                ? clampTemperature(current + 0.5, range)
                : null;
            const cooler =
              range && current !== null
                ? clampTemperature(current - 0.5, range)
                : null;
            const title =
              current !== null
                ? `Target ${formatNumber(current)}°C`
                : "Air conditioner";
            const subtitle = `${ac.on ? "On" : "Off"} · ${formatMode(ac.mode)} · Fan ${formatFanSpeed(ac.fanSpeed)}`;
            const accessories: Widget.Accessory[] = [];
            if (ac.temperature !== null) {
              accessories.push({
                text: `${formatTemperature(ac.temperature)} room`,
                icon: Icon.Temperature,
                tooltip: "Room temperature",
              });
            }

            return (
              <Widget.List.Item
                key={`ac-${ac.id}`}
                id={`ac-${ac.id}`}
                title={title}
                subtitle={subtitle}
                icon={acIcon(ac)}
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
                    {warmer !== null &&
                    current !== null &&
                    warmer !== current ? (
                      <Action
                        title="Warmer"
                        icon={Icon.ArrowUp}
                        onAction={() => setSetpoint(ac, warmer)}
                      />
                    ) : null}
                    {cooler !== null &&
                    current !== null &&
                    cooler !== current ? (
                      <Action
                        title="Cooler"
                        icon={Icon.ArrowDown}
                        onAction={() => setSetpoint(ac, cooler)}
                      />
                    ) : null}
                  </ActionPanel>
                }
              />
            );
          })
        : null}
    </Widget.List>
  );
}
