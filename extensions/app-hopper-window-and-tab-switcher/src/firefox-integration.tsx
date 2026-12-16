import { Action, ActionPanel, Alert, Detail, Icon, Keyboard, Toast, confirmAlert, open, showToast } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { removeBrowserIntegration, type CleanupResult } from "./browser-integration-cleanup";
import { geckoConfig, type GeckoBrowserId } from "./browsers/gecko-config";
import {
  changeZenWorkspaceBridge,
  defaultZenApp,
  getZenWorkspaceBridgeStatus,
  type ZenBridgeAction,
} from "./browsers/zen-workspace-files";
import { getFirefoxCompanionVersions, isFirefoxBridgeConnected } from "./browsers/firefox";
import { hasFirefoxHostRegistration, installFirefoxHost, isFirefoxHostInstalled } from "./browsers/firefox-integration";
import { downloadFirefoxCompanion, getFirefoxCompanionRelease } from "./browsers/firefox-companion";
import { firefoxSetup, type IntegrationStatus, type SetupAction } from "./firefox-setup";

async function loadStatus(browserId: GeckoBrowserId, appPath?: string): Promise<IntegrationStatus> {
  const [installed, registered, connected, versions, release, bridge] = await Promise.all([
    isFirefoxHostInstalled(browserId),
    hasFirefoxHostRegistration(browserId),
    isFirefoxBridgeConnected(browserId),
    getFirefoxCompanionVersions(browserId),
    getFirefoxCompanionRelease(),
    browserId === "zen" ? getZenWorkspaceBridgeStatus(appPath) : undefined,
  ]);
  return { installed, registered, connected, versions, release, bridge };
}

type IntegrationProps = { browserId?: GeckoBrowserId; appPath?: string };

export function FirefoxIntegrationView({ browserId = "firefox", appPath }: IntegrationProps = {}) {
  const { appName, bundleId } = geckoConfig(browserId);
  const { data, error, isLoading, revalidate } = useCachedPromise(loadStatus, [browserId, appPath]);
  const busy = useRef(false);
  const [isBusy, setBusy] = useState(false);
  const [cleanup, setCleanup] = useState<CleanupResult>();
  const { markdown, actions } = firefoxSetup({ browserId, data, isLoading, isBusy, error, cleanup });

  async function perform(title: string, operation: () => Promise<{ title: string; message: string }>) {
    if (busy.current) return;
    busy.current = true;
    setBusy(true);
    setCleanup(undefined);
    const toast = await showToast({ style: Toast.Style.Animated, title });
    try {
      const result = await operation();
      toast.style = Toast.Style.Success;
      toast.title = result.title;
      toast.message = result.message;
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: `${appName} integration could not be changed` });
    } finally {
      // Loading errors are displayed by useCachedPromise in the detail view.
      revalidate();
      busy.current = false;
      setBusy(false);
    }
  }

  async function removeIntegration(removeTitle: string) {
    const bridgeNotice = browserId === "zen" ? " The Zen Workspace Bridge will also be removed if installed." : "";
    if (
      busy.current ||
      !(await confirmAlert({
        title: `${removeTitle}?`,
        message: `This removes the ${appName} helper and cached installers shared by all copies of App Hopper. Connected ${appName} companions will be asked to uninstall.${bridgeNotice} Older or offline profiles may need manual removal in about:addons.`,
        primaryAction: { title: removeTitle, style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    await perform(`Removing ${appName} integration`, async () => {
      const result = await removeBrowserIntegration(browserId, appPath, cleanup?.error ? cleanup : undefined);
      setCleanup(result);
      if (result.error) throw result.error;
      return { title: `Local ${appName} integration removed`, message: result.message };
    });
  }

  async function changeBridge(action: ZenBridgeAction, title: string) {
    if (busy.current || browserId !== "zen") return;
    const removing = action === "remove";
    const target = appPath ?? defaultZenApp;
    const message = removing
      ? `Remove only App Hopper’s two AutoConfig files from ${target}. The companion and local helper will stay installed. Restart Zen to finish.`
      : `App Hopper will write two files inside ${target}. This disables the AutoConfig sandbox so the bridge can run with browser privileges at startup. It lets the companion read tabs in other Spaces. Zen updates may remove it. Restart Zen to apply the change.`;
    if (
      !(await confirmAlert({
        title: `${title}?`,
        message,
        primaryAction: { title, style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    await perform(title, async () => {
      await changeZenWorkspaceBridge(action, target);
      const result = removing ? "removed" : action === "install" ? "installed" : "updated";
      return { title: `Workspace Bridge ${result}`, message: "Quit and reopen Zen to apply the change." };
    });
  }

  async function enable() {
    await perform(`Preparing ${appName} companion`, async () => {
      const release = data?.release;
      if (!release) throw new Error(`A signed ${appName} companion download is not available yet.`);
      const file = await downloadFirefoxCompanion(release, undefined, browserId);
      // Updating the companion should not redirect a working registration to a different build.
      if (!(await isFirefoxHostInstalled(browserId))) await installFirefoxHost(browserId);
      await open(file, bundleId);
      return {
        title: `Confirm installation in ${appName}`,
        message: `${appName} will verify the companion signature. Return here and check the connection after installing.`,
      };
    });
  }

  async function repair() {
    await perform(`Repairing ${appName} integration`, async () => {
      await installFirefoxHost(browserId);
      return {
        title: "Local helper is ready",
        message: `Click the companion's toolbar button or restart ${appName}, then check the connection.`,
      };
    });
  }

  function checkConnection() {
    if (!cleanup?.error) setCleanup(undefined);
    return revalidate();
  }

  function renderAction(item: SetupAction) {
    const { title } = item;
    switch (item.kind) {
      case "companion":
        return <Action key={title} title={title} icon={Icon.Download} onAction={enable} />;
      case "helper":
        return <Action key={title} title={title} icon={Icon.WrenchScrewdriver} onAction={repair} />;
      case "check":
        return (
          <Action
            key={title}
            title={title}
            icon={Icon.Repeat}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={checkConnection}
          />
        );
      case "manage":
        return <Action key={title} title={title} icon={Icon.Globe} onAction={() => open("about:addons", bundleId)} />;
      case "bridge": {
        const removing = item.action === "remove";
        return (
          <Action
            key={title}
            title={title}
            icon={removing ? Icon.Trash : Icon.Download}
            style={removing ? Action.Style.Destructive : undefined}
            onAction={() => changeBridge(item.action, title)}
          />
        );
      }
      case "remove":
        return (
          <Action
            key={title}
            title={title}
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onAction={() => removeIntegration(title)}
          />
        );
    }
  }

  return (
    <Detail
      navigationTitle={`${appName} Integration`}
      markdown={markdown}
      isLoading={isLoading || isBusy}
      actions={<ActionPanel>{actions.map(renderAction)}</ActionPanel>}
    />
  );
}

export function FirefoxIntegrationAction({ browserId = "firefox", appPath }: IntegrationProps = {}) {
  const { appName } = geckoConfig(browserId);
  return (
    <Action.Push
      title={`Set up ${appName} Integration`}
      icon={Icon.Plug}
      target={<FirefoxIntegrationView browserId={browserId} appPath={appPath} />}
    />
  );
}
