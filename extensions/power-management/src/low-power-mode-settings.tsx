import { Action, ActionPanel, Color, Icon, List, Toast, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";
import { getPowerBackend } from "./power/powerManagement";
import { PowerMode, PowerSource, type PowerProfiles } from "./power/types";
import { refreshLowPowerMenuBar } from "./utils/powerCommands";

const powerProfiles = [
  { source: PowerSource.AC, label: "AC power", icon: Icon.Plug },
  { source: PowerSource.Battery, label: "battery power", icon: Icon.Battery },
];

enum SettingsPhase {
  Loading,
  Ready,
  Saving,
  Unavailable,
}

type SettingsState =
  | { phase: SettingsPhase.Loading | SettingsPhase.Unavailable }
  | { phase: SettingsPhase.Ready | SettingsPhase.Saving; profiles: PowerProfiles };

export default function LowPowerModeSettings() {
  const [state, setState] = useState<SettingsState>({ phase: SettingsPhase.Loading });

  useEffect(() => {
    let active = true;

    async function loadProfiles() {
      try {
        const currentProfiles = await getPowerBackend().getProfiles();
        if (active) setState({ phase: SettingsPhase.Ready, profiles: currentProfiles });
      } catch (error) {
        if (active) {
          setState({ phase: SettingsPhase.Unavailable });
          await showFailureToast(error, { title: "Could not read power settings" });
        }
      }
    }

    void loadProfiles();
    return () => {
      active = false;
    };
  }, []);

  async function changeLowPowerMode(source: PowerSource, label: string, enabled: boolean) {
    if (state.phase !== SettingsPhase.Ready) return;

    const mode = enabled ? PowerMode.Low : PowerMode.Automatic;
    const { profiles } = state;
    setState({ phase: SettingsPhase.Saving, profiles });

    try {
      await getPowerBackend().setMode(mode, source);
    } catch (error) {
      setState({ phase: SettingsPhase.Ready, profiles });
      await showFailureToast(error, { title: `Could not change Low Power Mode on ${label}` });
      return;
    }

    setState({ phase: SettingsPhase.Ready, profiles: { ...profiles, [source]: mode } });
    refreshLowPowerMenuBar();
    await showToast({
      title: `Low Power Mode ${enabled ? "enabled" : "disabled"} on ${label}`,
      style: Toast.Style.Success,
    });
  }

  const profiles = "profiles" in state ? state.profiles : undefined;
  const isLoading = state.phase === SettingsPhase.Loading || state.phase === SettingsPhase.Saving;

  return (
    <List navigationTitle="Low Power Mode Settings" isLoading={isLoading}>
      {powerProfiles.map(({ source, label, icon }) => {
        const mode = profiles?.[source];
        const enabled = mode === PowerMode.Low;

        return (
          <List.Item
            key={source}
            title={`Low Power on ${label}`}
            subtitle={mode === undefined ? "Unavailable" : enabled ? "Enabled" : "Disabled"}
            icon={{ source: icon, tintColor: enabled ? Color.Yellow : Color.Blue }}
            actions={
              mode !== undefined && state.phase === SettingsPhase.Ready ? (
                <ActionPanel>
                  <Action
                    title={enabled ? "Disable" : "Enable"}
                    onAction={() => changeLowPowerMode(source, label, !enabled)}
                  />
                </ActionPanel>
              ) : undefined
            }
          />
        );
      })}
    </List>
  );
}
