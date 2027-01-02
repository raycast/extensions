import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { useState } from "react";
import { setZone, type ZoneState } from "@oscartbeaumont/airtouch";
import { errorMessage, runControlAction } from "../lib/actions";
import { getConfig } from "../lib/config";
import { useAirTouchState } from "../lib/state";

const BLANK_LABEL = "\u00a0";

function openStatus() {
  return launchCommand({ name: "status", type: LaunchType.UserInitiated });
}

export default function AirTouchRoomsWidget() {
  const { data, isLoading, error, revalidate } = useAirTouchState();
  const [busy, setBusy] = useState(false);
  const zones = data?.zones ?? [];

  const toggleZone = async (zone: ZoneState) => {
    const power = zone.on ? "off" : "on";
    setBusy(true);
    try {
      const result = await runControlAction(
        `${power === "on" ? "Opening" : "Closing"} ${zone.name}…`,
        () => setZone(getConfig, { zone: zone.id, power }),
        (outcome) =>
          `${outcome.zone.name} ${power === "on" ? "opened" : "closed"}`,
      );
      if (result) await revalidate();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Widget.Gauges
      isLoading={isLoading || busy}
      variant={Widget.Gauges.Variant.Ring}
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
            onAction={() =>
              launchCommand({ name: "zones", type: LaunchType.UserInitiated })
            }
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
      {zones.map((zone) => {
        const statusColor = zone.on ? Color.Green : Color.SecondaryText;
        const tooltipParts = [
          zone.on ? "On" : "Off",
          `${zone.damper}% damper`,
          zone.spillActive ? "spill active" : null,
        ].filter((part): part is string => part !== null);

        return (
          <Widget.Gauges.Item
            key={zone.id}
            id={`zone-${zone.id}`}
            title={zone.name}
            icon={{
              source: zone.on ? Icon.CircleFilled : Icon.Circle,
              tintColor: statusColor,
            }}
            fraction={Math.max(0, Math.min(1, zone.damper / 100))}
            color={statusColor}
            value={BLANK_LABEL}
            tooltip={tooltipParts.join(" · ")}
            actions={
              <ActionPanel>
                <Action
                  title={zone.on ? "Turn Zone off" : "Turn Zone on"}
                  icon={Icon.Power}
                  onAction={() => toggleZone(zone)}
                />
                <Action
                  title="Open AirTouch"
                  icon={Icon.AppWindowList}
                  onAction={() => openStatus()}
                />
                <Action
                  title="Open Zone Controls"
                  icon={Icon.House}
                  onAction={() =>
                    launchCommand({
                      name: "zones",
                      type: LaunchType.UserInitiated,
                    })
                  }
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Gauges>
  );
}
