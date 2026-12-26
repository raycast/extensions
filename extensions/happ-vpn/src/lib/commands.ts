import { showHUD, showToast, Toast } from "@raycast/api";
import { recordDiscoveredServer } from "./countries";
import { getHappStatus, triggerHappAction, waitForConnectionState } from "./happ";
import { getUiLanguage, getUiStrings, localizeServerName } from "./i18n";

export type ConnectionCommandMode = "connect" | "disconnect";

/**
 * Executes a connect or disconnect command against Happ and reports the resulting state
 * with country names localized to Raycast's UI language.
 */
export async function runConnectionCommand(mode: ConnectionCommandMode): Promise<void> {
  const lang = getUiLanguage();
  const ui = getUiStrings(lang);

  try {
    const initial = await getHappStatus();
    if (!initial.installed) {
      await showToast({
        style: Toast.Style.Failure,
        title: lang === "ru" ? "Happ не установлен" : "Happ is not installed",
        message:
          lang === "ru"
            ? "Установите Happ Desktop или укажите путь в настройках расширения."
            : "Install Happ Desktop or set Custom Happ Executable Path in extension preferences.",
      });
      return;
    }

    if (initial.activeServer) {
      await recordDiscoveredServer(initial.activeServer, initial.subscriptions);
    }

    if (mode === "connect" && initial.connected) {
      const serverLabel = initial.activeServer?.name ? ` (${localizeServerName(initial.activeServer.name, lang)})` : "";
      await showHUD(`${ui.alreadyConnected}${serverLabel}`);
      return;
    }
    if (mode === "disconnect" && !initial.connected) {
      await showHUD(ui.alreadyDisconnected);
      return;
    }

    const expectedConnected = mode === "connect";
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: expectedConnected ? ui.connectingToast : ui.disconnectingToast,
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
          ? ` (${localizeServerName(updated.activeServer.name, lang)})`
          : "";
      await showHUD(expectedConnected ? `${ui.vpnConnectedHud}${serverLabel}` : ui.vpnDisconnectedHud);
      return;
    }

    toast.style = Toast.Style.Success;
    toast.title = lang === "ru" ? `Команда ${mode} отправлена в Happ` : `Sent ${mode} command to Happ`;
    toast.message = updated.connected
      ? ui.connected
      : lang === "ru"
        ? "Проверьте статус в окне Happ"
        : "Check Happ window for connection status";
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: lang === "ru" ? `Ошибка команды ${mode}` : `Failed to ${mode} Happ VPN`,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
