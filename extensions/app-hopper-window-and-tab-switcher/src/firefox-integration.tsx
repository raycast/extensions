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
  type ZenBridgeStatus,
} from "./browsers/zen-workspace-files";
import { getFirefoxCompanionVersions, isFirefoxBridgeConnected } from "./browsers/firefox";
import { hasFirefoxHostRegistration, installFirefoxHost, isFirefoxHostInstalled } from "./browsers/firefox-integration";
import {
  downloadFirefoxCompanion,
  getFirefoxCompanionRelease,
  hasFirefoxCompanionUpdate,
} from "./browsers/firefox-companion";

async function loadStatus(browserId: GeckoBrowserId, appPath?: string) {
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

type IntegrationStatus = Awaited<ReturnType<typeof loadStatus>>;

function connectionState(data: IntegrationStatus | undefined, appName: string) {
  if (!data) return { status: "Checking connection…", hint: "" };
  if (data.connected) {
    if (!data.installed)
      return {
        status: `Connected for this ${appName} session. Repair the local helper before restarting ${appName}.`,
        hint: "",
      };
    const versions = [...new Set(data.versions)].join(", ");
    return { status: `Connected${versions ? ` — companion ${versions}` : ""}.`, hint: "" };
  }
  if (data.installed)
    return { status: "Not connected.", hint: "Click the companion's toolbar button, then check the connection." };
  if (data.registered)
    return { status: "Local helper needs repair.", hint: "Choose Repair Local Helper to reconnect." };
  const hint = data.release
    ? `Choose Enable ${appName} Integration, then confirm installation in ${appName}.`
    : "A signed companion download is not available yet.";
  return { status: "Not enabled.", hint };
}

function companionActionTitle(appName: string, updateAvailable: boolean, connected: boolean) {
  if (updateAvailable) return `Update ${appName} Companion`;
  if (connected) return `Reinstall ${appName} Companion`;
  return `Enable ${appName} Integration`;
}

const bridgeTitles = {
  install: "Install Workspace Bridge",
  update: "Update Workspace Bridge",
  remove: "Remove Workspace Bridge",
};

function bridgeState(
  status: ZenBridgeStatus,
  connected: boolean,
): {
  text: string;
  action?: "install" | "update";
  removable?: boolean;
} {
  switch (status) {
    case "conflict":
      return { text: "**Setup blocked.** Zen has a conflicting AutoConfig setup or an unmanaged file." };
    case "removal-only":
      return {
        text: "**Update blocked.** Check Zen’s AutoConfig and App Hopper files. You can still remove the bridge with ⌘K.",
        removable: true,
      };
    case "unavailable":
      return {
        text: "**Could not verify the bridge.** Check the Zen installation and App Hopper files, then press ⌘R.",
      };
    case "installed":
      return {
        text: connected
          ? "**Installed.** Restart Zen after bridge changes to search other Spaces with the sidebar hidden."
          : "**Installed.** Connect the companion to search other Spaces with the sidebar hidden.",
        removable: true,
      };
    default: {
      const action = status === "missing" ? "install" : "update";
      const label =
        status === "missing" ? "Not installed" : status === "incomplete" ? "Incomplete" : "Update available";
      return {
        action,
        removable: status !== "missing",
        text: [
          `**${label}.** To search other Spaces with the sidebar hidden, ${connected ? "" : "connect the companion, "}choose **${bridgeTitles[action]}** (⌘K) and restart Zen.`,
          "This changes Zen.app and disables the AutoConfig sandbox. To search without the bridge, show Zen’s sidebar (⌥⌘S in Compact Mode).",
        ].join("\n\n"),
      };
    }
  }
}

type IntegrationProps = { browserId?: GeckoBrowserId; appPath?: string };

export function FirefoxIntegrationView({ browserId = "firefox", appPath }: IntegrationProps = {}) {
  const { appName, bundleId } = geckoConfig(browserId);
  const { data, error, isLoading, revalidate } = useCachedPromise(loadStatus, [browserId, appPath]);
  const busy = useRef(false);
  const [isBusy, setBusy] = useState(false);
  const [cleanup, setCleanup] = useState<CleanupResult>();
  const removeTitle = `Remove ${appName} Integration`;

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

  async function removeIntegration() {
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

  async function changeBridge(action: ZenBridgeAction) {
    if (busy.current || browserId !== "zen") return;
    const removing = action === "remove";
    const title = bridgeTitles[action];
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

  const update = data?.release && hasFirefoxCompanionUpdate(data.versions, data.release) ? data.release : null;
  const updateAvailable = update !== null;
  const { status, hint } = connectionState(data, appName);
  const bridge = browserId === "zen" && data?.bridge ? bridgeState(data.bridge, data.connected) : undefined;
  const bridgeAction = bridge?.action;
  const canConfigure = !cleanup && !isLoading && !isBusy && !error;
  const canPrepare =
    canConfigure && browserId === "zen" && data && !data.connected && !data.installed && !data.registered;
  const canRepair = canConfigure && data && (data.connected ? !data.installed : data.installed || data.registered);
  const bridgeButton = canConfigure && bridgeAction && (
    <Action title={bridgeTitles[bridgeAction]} icon={Icon.Download} onAction={() => changeBridge(bridgeAction)} />
  );
  const bridgeFirst = browserId === "zen" && data?.connected && !updateAvailable;
  const companionButton = canConfigure &&
    data?.release &&
    (!data.versions.length || updateAvailable || data.versions.includes(data.release.version)) && (
      <Action
        title={companionActionTitle(appName, updateAvailable, data.connected)}
        icon={Icon.Download}
        onAction={enable}
      />
    );
  const updateHint = update ? `Companion ${update.version} is available. Choose Update ${appName} Companion.` : "";
  const markdown = [
    `# ${appName} Integration`,
    error ? `Could not check integration: ${error instanceof Error ? error.message : String(error)}` : status,
    cleanup ? cleanup.message : !error && hint,
    cleanup && `For ${appName} profiles that were offline, open about:addons to remove App Hopper Companion.`,
    !error && !cleanup && updateHint,
    !error && !cleanup && bridge && `## Workspace Bridge\n\n${bridge.text}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle={`${appName} Integration`}
      markdown={markdown}
      isLoading={isLoading || isBusy}
      actions={
        <ActionPanel>
          {bridgeFirst ? bridgeButton : companionButton}
          {canPrepare && <Action title="Prepare Local Helper" icon={Icon.WrenchScrewdriver} onAction={repair} />}
          <Action
            title="Check Connection"
            icon={Icon.Repeat}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => {
              if (!cleanup?.error) setCleanup(undefined);
              return revalidate();
            }}
          />
          {bridgeFirst ? companionButton : bridgeButton}
          {canRepair && <Action title="Repair Local Helper" icon={Icon.WrenchScrewdriver} onAction={repair} />}
          <Action
            title={`Manage ${appName} Companion`}
            icon={Icon.Globe}
            onAction={() => open("about:addons", bundleId)}
          />
          {canConfigure && bridge?.removable && (
            <Action
              title={bridgeTitles.remove}
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={() => changeBridge("remove")}
            />
          )}
          {!isBusy && (!cleanup || cleanup.error) && (
            <Action
              title={removeTitle}
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={removeIntegration}
            />
          )}
        </ActionPanel>
      }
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
