import { Action, ActionPanel, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { describeWifiStatus, getWifiStatus, setWifiPower, WifiStatus } from "../utils/wifi-status";

const WIFI_SETTINGS_URL = "x-apple.systempreferences:com.apple.wifi-settings-extension";

export default function WifiWidget() {
  const { showWifiName, showIpAddress } = getPreferenceValues<Preferences.Widgets.WiFi>();
  const { data, isLoading, revalidate } = useCachedPromise(getWifiStatus);
  const status: WifiStatus = data ?? { state: "unavailable" };
  const { title, subtitle } = describeWifiStatus(status, { name: showWifiName, ipAddress: showIpAddress });

  async function turnWifi(device: string, on: boolean) {
    try {
      await setWifiPower(device, on);
    } catch {
      throw new Error(on ? "Couldn't turn on Wi-Fi" : "Couldn't turn off Wi-Fi");
    }
    // Joining a network takes a moment after the power comes on.
    if (on) await new Promise((resolve) => setTimeout(resolve, 3000));
    revalidate();
  }

  return (
    <Widget.Status
      isLoading={isLoading}
      title={data ? title : "Wi-Fi"}
      subtitle={data ? subtitle : undefined}
      actions={
        <ActionPanel>
          <Action.Open title="Open Wi-Fi Settings" icon={Icon.Gear} target={WIFI_SETTINGS_URL} />
          {status.state === "connected" && status.ipAddress && (
            <Action.CopyToClipboard title="Copy IP Address" content={status.ipAddress} />
          )}
          {status.state === "off" && (
            <Action title="Turn On Wi-Fi" icon={Icon.Wifi} onAction={() => turnWifi(status.device, true)} />
          )}
          {status.state === "connected" && (
            <Action
              title="Turn Off Wi-Fi and Disconnect"
              icon={Icon.WifiDisabled}
              style={Action.Style.Destructive}
              onAction={() => turnWifi(status.device, false)}
            />
          )}
          {status.state === "disconnected" && (
            <Action
              title="Turn Off Wi-Fi"
              icon={Icon.WifiDisabled}
              style={Action.Style.Destructive}
              onAction={() => turnWifi(status.device, false)}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
