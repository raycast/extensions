import {
  Action,
  ActionPanel,
  Icon,
  List,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { useCallback } from "react";
import { createEcoFlowClient } from "./api/runtime";
import { batteryScope } from "./devices/battery-cache";
import { maskSerialNumber } from "./devices/service";
import { saveWatchedSerial } from "./devices/watch-selection";
import { useAsyncValue } from "./hooks/useAsyncValue";

export default function ChooseWatchedDevice() {
  const prefs = getPreferenceValues<Preferences>();
  const scope = batteryScope(prefs);
  const override = Boolean(prefs.watchedDeviceSerial?.trim());
  const load = useCallback(
    async () => (override ? [] : createEcoFlowClient(AbortSignal.timeout(15_000)).listDevices()),
    [override],
  );
  const { data, isLoading, error, revalidate } = useAsyncValue(load);
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Find an EcoFlow device">
      {data?.map((device) => {
        const title = device.deviceName?.trim() || device.productName?.trim() || maskSerialNumber(device.sn);
        return (
          <List.Item
            key={device.sn}
            title={title}
            subtitle={maskSerialNumber(device.sn)}
            accessories={[{ text: device.online === 1 ? "Online" : "Offline" }]}
            actions={
              <ActionPanel>
                <Action
                  title="Watch This Device"
                  icon={Icon.Eye}
                  onAction={async () => {
                    await saveWatchedSerial(scope, device.sn);
                    await showToast({ style: Toast.Style.Success, title: "Watching " + title });
                  }}
                />
              </ActionPanel>
            }
          />
        );
      })}
      {!data?.length && (
        <List.EmptyView
          title={
            override
              ? "Device Watch uses the serial from settings"
              : error
                ? "Could not load devices"
                : "No devices found"
          }
          description={
            override ? "Clear the serial number to choose a device here." : "Check the account and connection."
          }
          actions={
            <ActionPanel>
              <Action title="Extension Preferences" onAction={openExtensionPreferences} />
              <Action title="Retry" onAction={revalidate} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
