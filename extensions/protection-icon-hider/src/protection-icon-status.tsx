import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  Keyboard,
  List,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useState } from "react";
import type { HiderInfo } from "./lib/hider";
import {
  askForAccessibilityAccess,
  isHidingEnabled,
  PROTECTION_SETTINGS_URL,
  readDiagnostics,
  readHiderInfo,
  restartHiding,
  startHiding,
  stopHiding,
  writeHiderConfig,
} from "./lib/hider";

interface State {
  info: HiderInfo;
  enabled: boolean;
}

interface Summary {
  title: string;
  detail: string;
  icon: { source: Icon; tintColor: Color };
}

function summarize({ info, enabled }: State): Summary {
  const warning = (source: Icon) => ({ source, tintColor: Color.Orange });
  if (!info.running) {
    return enabled
      ? {
          title: "Starting the hider",
          detail: "Raycast starts it again within a minute, or use Restart Hider.",
          icon: warning(Icon.Clock),
        }
      : {
          title: "Not hiding the icon",
          detail: "The System & App Protection Override icon shows as usual.",
          icon: { source: Icon.Eye, tintColor: Color.SecondaryText },
        };
  }
  if (!info.trusted || info.status === "needsAccess") {
    return {
      title: "Raycast needs access",
      detail:
        "In Privacy & Security ▸ System & App Protection Override, turn on Raycast. The hider needs it to find the icon, and starts right away.",
      icon: warning(Icon.Lock),
    };
  }
  switch (info.status) {
    case "island":
      return {
        title: "One more step on this Mac",
        detail:
          "macOS shows the icon around the camera, where no app can cover it. In System & App Protection Override, open the details of each app and turn off Live Activity: the icon then moves to the menu bar, where it is hidden.",
        icon: warning(Icon.ExclamationMark),
      };
    case "hiding":
      return {
        title: "Hiding the icon",
        detail: "The System & App Protection Override icon is in your menu bar, out of sight.",
        icon: { source: Icon.EyeDisabled, tintColor: Color.Green },
      };
    default:
      return {
        title: "Ready",
        detail: info.showsProtectionIcon
          ? "The icon isn't in your menu bar right now. It is hidden as soon as it appears."
          : `macOS ${info.macOSVersion} doesn't show this icon. It is hidden as soon as it appears, from macOS 27.3.`,
        icon: { source: Icon.CheckCircle, tintColor: Color.Green },
      };
  }
}

export default function Command() {
  const [state, setState] = useState<State>();
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [info, enabled] = await Promise.all([readHiderInfo(), isHidingEnabled()]);
      setState({ info, enabled });
    } catch (error) {
      await showFailureToast(error, { title: "Could not read the hider status" });
    }
  }, []);

  useEffect(() => {
    // Opening this command is also how a changed preference reaches a running hider right away.
    writeHiderConfig().catch(() => undefined);
    refresh();
    const timer = setInterval(refresh, 1500);
    return () => clearInterval(timer);
  }, [refresh]);

  async function run(title: string, action: () => Promise<unknown>, success: string) {
    setBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title });
    try {
      await action();
      toast.style = Toast.Style.Success;
      toast.title = success;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = `${title.replace(/…$/, "")} failed`;
      toast.message = error instanceof Error ? error.message : String(error);
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  async function copyDiagnostics() {
    try {
      await Clipboard.copy(await readDiagnostics());
      await showToast({ style: Toast.Style.Success, title: "Copied diagnostics" });
    } catch (error) {
      await showFailureToast(error, { title: "Could not read diagnostics" });
    }
  }

  const summary = state ? summarize(state) : undefined;
  const hiding = state ? state.enabled || state.info.running : false;
  const needsAccess = state
    ? state.info.running && (!state.info.trusted || state.info.status === "needsAccess")
    : false;

  const toggleAction = hiding ? (
    <Action
      title="Show Protection Icon"
      icon={Icon.Eye}
      onAction={() => run("Showing the icon…", stopHiding, "Protection icon shown")}
    />
  ) : (
    <Action
      title="Hide Protection Icon"
      icon={Icon.EyeDisabled}
      onAction={() => run("Hiding the icon…", startHiding, "Hiding the protection icon")}
    />
  );
  const settingsAction = (
    <Action
      title="Open System & App Protection Override"
      icon={Icon.Gear}
      shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
      onAction={() => open(PROTECTION_SETTINGS_URL)}
    />
  );
  const sharedActions = (
    <>
      <ActionPanel.Section>
        <Action
          title="Restart Hider"
          icon={Icon.RotateClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => run("Restarting the hider…", restartHiding, "Hider restarted")}
        />
        <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        <Action
          title="Copy Diagnostics"
          icon={Icon.Clipboard}
          shortcut={Keyboard.Shortcut.Common.Copy}
          onAction={copyDiagnostics}
        />
      </ActionPanel.Section>
    </>
  );

  return (
    <List isLoading={!state || busy}>
      {state && summary && (
        <>
          <List.Section title="Status">
            <List.Item
              title={summary.title}
              subtitle={summary.detail}
              icon={summary.icon}
              accessories={[
                { tag: { value: hiding ? "On" : "Off", color: hiding ? Color.Green : Color.SecondaryText } },
                ...(state.info.pid ? [{ text: `PID ${state.info.pid}`, tooltip: "Background hider process" }] : []),
              ]}
              actions={
                <ActionPanel>
                  {needsAccess ? (
                    <Action
                      title="Grant Access"
                      icon={Icon.Lock}
                      onAction={async () => {
                        if (!(await askForAccessibilityAccess())) await open(PROTECTION_SETTINGS_URL);
                      }}
                    />
                  ) : state.info.status === "island" ? (
                    settingsAction
                  ) : (
                    toggleAction
                  )}
                  {needsAccess || state.info.status === "island" ? toggleAction : settingsAction}
                  {sharedActions}
                </ActionPanel>
              }
            />
          </List.Section>
          <List.Section title="Details">
            <List.Item
              title="Accessibility Access"
              subtitle="Raycast, in System & App Protection Override"
              icon={state.info.trusted ? Icon.CheckCircle : Icon.XMarkCircle}
              accessories={[{ text: state.info.trusted ? "Granted" : "Not granted" }]}
              actions={
                <ActionPanel>
                  {settingsAction}
                  {sharedActions}
                </ActionPanel>
              }
            />
            <List.Item
              title="Keep Hidden After Restarts"
              subtitle="The Hide Protection Icon command checks on the hider every minute"
              icon={Icon.Repeat}
              accessories={[{ text: state.enabled ? "On" : "Off" }]}
              actions={
                <ActionPanel>
                  {toggleAction}
                  {sharedActions}
                </ActionPanel>
              }
            />
            <List.Item
              title="macOS"
              subtitle={state.info.showsProtectionIcon ? "Shows the protection icon" : "Shows the icon from 27.3"}
              icon={Icon.Monitor}
              accessories={[{ text: state.info.macOSVersion }]}
              actions={<ActionPanel>{sharedActions}</ActionPanel>}
            />
          </List.Section>
        </>
      )}
    </List>
  );
}
