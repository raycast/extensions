import { Action, ActionPanel, Color, Icon, List, Toast, showToast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { getPowerBackend } from "./power/powerManagement";
import { PowerMode, PowerSource } from "./power/types";
import { refreshLowPowerMenuBar } from "./utils/powerCommands";

const powerProfiles = [
  { source: PowerSource.AC, label: "AC power", icon: Icon.Plug },
  { source: PowerSource.Battery, label: "battery power", icon: Icon.Battery },
];

export default function LowPowerModeSettings() {
  const { data: profiles, isLoading, error, revalidate } = usePromise(async () => getPowerBackend().getProfiles());
  const [isSaving, setIsSaving] = useState(false);
  const isBusy = isLoading || isSaving;

  async function changeLowPowerMode(source: PowerSource, label: string, enabled: boolean) {
    if (isBusy) return;

    const mode = enabled ? PowerMode.Low : PowerMode.Automatic;
    setIsSaving(true);

    try {
      await getPowerBackend().setMode(mode, source);
    } catch (error) {
      await showFailureToast(error, { title: `Could not change Low Power Mode on ${label}` });
      return;
    } finally {
      setIsSaving(false);
    }

    refreshLowPowerMenuBar();
    await revalidate();
    await showToast({
      title: `Low Power Mode ${enabled ? "enabled" : "disabled"} on ${label}`,
      style: Toast.Style.Success,
    });
  }

  return (
    <List navigationTitle="Low Power Mode Settings" isLoading={isBusy}>
      {error && (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not read power settings"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
      {profiles &&
        powerProfiles.map(({ source, label, icon }) => {
          const mode = profiles[source];
          const enabled = mode === PowerMode.Low;

          return (
            <List.Item
              key={source}
              title={`Low Power on ${label}`}
              subtitle={mode === undefined ? "Unavailable" : enabled ? "Enabled" : "Disabled"}
              icon={{ source: icon, tintColor: enabled ? Color.Yellow : Color.Blue }}
              actions={
                mode !== undefined && !isBusy ? (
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
