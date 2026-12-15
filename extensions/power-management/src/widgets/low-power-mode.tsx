import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  open,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { getPowerBackend } from "../power/powerManagement";
import { PowerMode, PowerSource, type PowerStatus } from "../power/types";

const refreshIntervalsMs = {
  "5": 5_000,
  "15": 15_000,
  "30": 30_000,
} satisfies Record<Preferences.Widgets.LowPowerMode["refreshInterval"], number>;

const CRITICAL_BATTERY_PERCENTAGE = 10;
const LOW_BATTERY_PERCENTAGE = 30;

enum ClickAction {
  ToggleLowPowerMode = "toggle-low-power-mode",
  OpenLowPowerModeSettings = "low-power-mode-settings",
  OpenMacOSBatterySettings = "macos-battery-settings",
}

enum WidgetPhase {
  Loading,
  Ready,
  Unavailable,
}

type WidgetState =
  | { phase: WidgetPhase.Loading | WidgetPhase.Unavailable }
  | { phase: WidgetPhase.Ready; status: PowerStatus };

const powerModeLabels: Record<PowerMode, string> = {
  [PowerMode.Automatic]: "Automatic",
  [PowerMode.Low]: "Low Power",
  [PowerMode.High]: "High Power",
};

const widgetActions = [
  {
    id: ClickAction.ToggleLowPowerMode,
    title: "Toggle Low Power Mode",
    icon: Icon.Bolt,
    run: () => launchCommand({ name: ClickAction.ToggleLowPowerMode, type: LaunchType.UserInitiated }),
  },
  {
    id: ClickAction.OpenLowPowerModeSettings,
    title: "Open Low Power Mode Settings",
    icon: Icon.Gear,
    run: () => launchCommand({ name: ClickAction.OpenLowPowerModeSettings, type: LaunchType.UserInitiated }),
  },
  {
    id: ClickAction.OpenMacOSBatterySettings,
    title: "Open macOS Battery Settings",
    icon: Icon.Battery,
    run: () => open(getPowerBackend().systemSettingsUrl),
  },
];

function getBatteryRingColor(percentage: number): Color {
  if (percentage <= CRITICAL_BATTERY_PERCENTAGE) return Color.Red;
  if (percentage <= LOW_BATTERY_PERCENTAGE) return Color.Yellow;
  return Color.Green;
}

export default function PowerStatusWidget() {
  const { clickAction, refreshInterval, showPowerSourceIcon, showPowerMode, showAdapterWattage } =
    getPreferenceValues<Preferences.Widgets.LowPowerMode>();
  const refreshIntervalMs = refreshIntervalsMs[refreshInterval] ?? refreshIntervalsMs["5"];
  const [state, setState] = useState<WidgetState>({ phase: WidgetPhase.Loading });

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function refreshStatus() {
      try {
        const currentStatus = await getPowerBackend().getStatus(showAdapterWattage);
        if (active) setState({ phase: WidgetPhase.Ready, status: currentStatus });
      } catch {
        if (active) setState({ phase: WidgetPhase.Unavailable });
      }

      if (active) timer = setTimeout(refreshStatus, refreshIntervalMs);
    }

    void refreshStatus();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [refreshIntervalMs, showAdapterWattage]);

  const status = state.phase === WidgetPhase.Ready ? state.status : undefined;
  const powerSource = showPowerSourceIcon ? status?.powerSource : undefined;
  const powerSourceLabel = powerSource === PowerSource.AC ? "Plugged In" : powerSource && "On Battery";
  const mode = showPowerMode && status?.mode !== undefined ? powerModeLabels[status.mode] : undefined;
  const adapterWattage =
    showAdapterWattage && status?.adapterWatts !== undefined ? `${status.adapterWatts} W` : undefined;
  const batteryDetails = [mode, adapterWattage].filter(Boolean).join(" · ");
  const powerDetails = [powerSourceLabel, adapterWattage].filter(Boolean).join(" · ");
  const primaryAction = widgetActions.find(({ id }) => id === clickAction) ?? widgetActions[0];
  const orderedActions = [primaryAction, ...widgetActions.filter((action) => action !== primaryAction)];

  return (
    <Widget.Gauges
      isLoading={state.phase === WidgetPhase.Loading}
      actions={
        <ActionPanel>
          {orderedActions.map(({ id, title, icon, run }) => (
            <Action key={id} title={title} icon={icon} onAction={run} />
          ))}
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={state.phase === WidgetPhase.Unavailable ? "Power Status Unavailable" : mode ?? "Power Status"}
        subtitle={powerDetails || undefined}
      />
      {status?.batteryPercentage !== undefined && (
        <Widget.Gauges.Item
          title={showPowerSourceIcon ? "Battery" : batteryDetails || "Battery"}
          value={`${status.batteryPercentage}%`}
          fraction={status.batteryPercentage / 100}
          icon={showPowerSourceIcon ? (powerSource === PowerSource.AC ? Icon.Plug : Icon.Battery) : undefined}
          subtitle={showPowerSourceIcon ? batteryDetails || undefined : undefined}
          tooltip={powerSourceLabel}
          color={getBatteryRingColor(status.batteryPercentage)}
        />
      )}
    </Widget.Gauges>
  );
}
