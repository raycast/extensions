import { Action, ActionPanel, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { describeWifiStatus, getWifiStatus, setWifiPower, WifiStatus } from "../utils/wifi-status";

const WIFI_SETTINGS_URL = "x-apple.systempreferences:com.apple.wifi-settings-extension";
// The manifest's interval applies only while the card is hidden. While it is on screen, this picks up
// changes made elsewhere, like joining another network in System Settings. One read runs a few short system
// commands, well under a second.
const VISIBLE_REFRESH_MS = 30_000;

export default function WifiWidget() {
  const { showWifiName, showIpAddress } = getPreferenceValues<Preferences.Widgets.WiFi>();
  const { data, isLoading, revalidate } = useCachedPromise(getWifiStatus);

  useEffect(() => {
    const timer = setInterval(() => void revalidate(), VISIBLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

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
            <Action title="Turn on Wi-Fi" icon={Icon.Wifi} onAction={() => turnWifi(status.device, true)} />
          )}
          {status.state === "connected" && (
            <Action
              title="Turn off Wi-Fi and Disconnect"
              icon={Icon.WifiDisabled}
              style={Action.Style.Destructive}
              onAction={() => turnWifi(status.device, false)}
            />
          )}
          {status.state === "disconnected" && (
            <Action
              title="Turn off Wi-Fi"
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
