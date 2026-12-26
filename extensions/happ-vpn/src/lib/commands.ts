import { showHUD, showToast, Toast } from "@raycast/api";
import { recordDiscoveredServer } from "./countries";
import { normalizeServerNameToEnglish } from "./country-names";
import { getHappStatus, triggerHappAction, waitForConnectionState } from "./happ";

export type ConnectionCommandMode = "connect" | "disconnect";

/**
 * Executes a connect or disconnect command against Happ and reports the verified state.
 */
export async function runConnectionCommand(mode: ConnectionCommandMode): Promise<void> {
  try {
    const initial = await getHappStatus();
    if (!initial.installed) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Happ is not installed",
        message: "Install Happ Desktop or set Custom Happ Executable Path in extension preferences.",
      });
      return;
    }

    if (initial.activeServer) {
      await recordDiscoveredServer(initial.activeServer, initial.subscriptions);
    }

    if (mode === "connect" && initial.connected) {
      const serverLabel = initial.activeServer?.name
        ? ` (${normalizeServerNameToEnglish(initial.activeServer.name)})`
        : "";
      await showHUD(`Happ VPN is already connected${serverLabel}`);
      return;
    }
    if (mode === "disconnect" && !initial.connected) {
      await showHUD("Happ VPN is already disconnected");
      return;
    }

    const expectedConnected = mode === "connect";
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: expectedConnected ? "Connecting Happ VPN..." : "Disconnecting Happ VPN...",
    });

    await triggerHappAction(mode);
    const updated = await waitForConnectionState(expectedConnected);

    if (updated.activeServer) {
      await recordDiscoveredServer(updated.activeServer, updated.subscriptions);
    }

    if (updated.connected === expectedConnected) {
      await toast.hide();
      const serverLabel =
        expectedConnected && updated.activeServer?.name
          ? ` (${normalizeServerNameToEnglish(updated.activeServer.name)})`
          : "";
      await showHUD(expectedConnected ? `Happ VPN Connected${serverLabel}` : "Happ VPN Disconnected");
      return;
    }

    toast.style = Toast.Style.Failure;
    toast.title = expectedConnected
      ? "Timed out waiting for Happ VPN to connect"
      : "Timed out waiting for Happ VPN to disconnect";
    toast.message = "Check Happ Desktop for connection status.";
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: `Failed to ${mode} Happ VPN`,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
