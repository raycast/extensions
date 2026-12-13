import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { ReactNode } from "react";
import { runAppleScript, showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { AddDeviceForm, InstallForm, PairForm, RenameForm } from "./components/Forms";
import { SetupGuide } from "./components/SetupGuide";
import type { AndroidDevicesContext } from "./install-apk";
import {
  ADB_INSTALL_COMMAND,
  adbVersion,
  AdbDevice,
  DeviceKind,
  disconnect,
  findAdb,
  findBrew,
  HOMEBREW_INSTALL_COMMAND,
  listDevicesDetailed,
} from "./lib/adb";
import { discoverDevices, FoundDevice } from "./lib/discovery";
import { errorMessage, run, tail } from "./lib/exec";
import { addressOf, defaultDevice, loadState, removeDevice, SavedDevice, setDefaultDevice } from "./lib/storage";
import { connectAndSave, ensureConnected } from "./lib/device";

interface ToolStatus {
  brew?: string;
  adb?: { path: string; version: string };
  adbError?: string;
}

async function getToolStatus(): Promise<ToolStatus> {
  const brew = findBrew();
  try {
    const adb = findAdb();
    return { brew, adb: adb ? { path: adb, version: await adbVersion(adb) } : undefined };
  } catch (error) {
    return { brew, adbError: errorMessage(error) };
  }
}

async function openInTerminal(command: string) {
  const escaped = command.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  try {
    await runAppleScript(`tell application "Terminal"\nactivate\ndo script "${escaped}"\nend tell`);
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Open Terminal" });
  }
}

async function installAdbWithBrew(brew: string, onDone: () => void) {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Installing ADB with Homebrew…",
    message: "This can take a minute",
  });
  try {
    const result = await run(brew, ["install", "--cask", "android-platform-tools"], 15 * 60_000);
    if (result.code !== 0 || !findAdb()) throw new Error(tail(result.stderr || result.stdout, 3) || "Homebrew failed");
    toast.style = Toast.Style.Success;
    toast.title = "ADB installed";
    toast.message = "Now pick your device below";
    onDone();
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't install ADB";
    toast.message = errorMessage(error);
    toast.primaryAction = { title: "Install in Terminal", onAction: () => openInTerminal(ADB_INSTALL_COMMAND) };
  }
}

export default function Command(props: LaunchProps<{ launchContext?: AndroidDevicesContext }>) {
  const tools = useCachedPromise(getToolStatus);
  const saved = useCachedPromise(loadState);
  const adb = tools.data?.adb?.path;
  const pickDevice = saved.data ? defaultDevice(saved.data) : undefined;
  // "Install APK" with nothing selected in Finder opens straight into the file picker.
  const isPicking =
    Boolean(props.launchContext?.pickApk) && (saved.isLoading || tools.isLoading || (adb && pickDevice));
  const discovery = useCachedPromise(discoverDevices, [], { keepPreviousData: true, execute: !isPicking });
  const attached = usePromise(
    async (path?: string): Promise<AdbDevice[]> => (path ? listDevicesDetailed(path) : []),
    [adb],
  );
  const states = Object.fromEntries((attached.data ?? []).map((device) => [device.serial, device.state]));

  const entries = saved.data?.entries ?? [];
  const current = saved.data ? defaultDevice(saved.data) : undefined;
  const isSaved = (device: FoundDevice) =>
    entries.some((entry) => entry.host === device.host || (entry.mac !== undefined && entry.mac === device.mac));
  const found = (discovery.data ?? []).filter((device) => !isSaved(device));
  const usbDevices = (attached.data ?? []).filter(
    (device) => device.isUsb && !entries.some((entry) => entry.usb && entry.host === device.serial),
  );

  const refreshSaved = () => {
    saved.revalidate();
    attached.revalidate();
  };
  const refreshAll = () => {
    tools.revalidate();
    refreshSaved();
    discovery.revalidate();
  };

  const globalActions = (
    <ActionPanel.Section>
      <Action.Push
        title="Add Device by Address…"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<AddDeviceForm onSaved={refreshSaved} />}
      />
      <Action.Push
        title="Pair with Code…"
        icon={Icon.Link}
        shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
        target={<PairForm onSaved={refreshSaved} />}
      />
      <Action
        title="Rescan Network"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refreshAll}
      />
      <Action.Push title="Show Setup Guide" icon={Icon.QuestionMark} target={<SetupGuide />} />
    </ActionPanel.Section>
  );

  const connect = async (device: FoundDevice) => {
    if (!adb) {
      await showFailureToast(new Error("Install ADB first (see Setup)."), { title: "ADB not installed" });
      return;
    }
    const entry = await connectAndSave(adb, {
      host: device.host,
      port: device.adbPort ?? 5555,
      name: device.name,
      mac: device.mac,
      mdnsNames: device.mdnsNames,
    });
    if (entry) refreshSaved();
  };

  const saveUsb = async (device: AdbDevice) => {
    if (!adb) return;
    const entry = await connectAndSave(adb, { host: device.serial, port: 0, usb: true });
    if (entry) refreshSaved();
  };

  const reconnect = async (entry: SavedDevice) => {
    if (!adb) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: `Reconnecting to ${entry.name}…` });
    try {
      await disconnect(adb, addressOf(entry));
      const address = await ensureConnected(adb, entry, toast);
      toast.style = Toast.Style.Success;
      toast.title = `Connected to ${entry.name}`;
      toast.message = address;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = `Couldn't connect to ${entry.name}`;
      toast.message = errorMessage(error);
    }
    refreshSaved();
  };

  if (isPicking) {
    return adb && pickDevice ? <InstallForm adb={adb} entry={pickDevice} isRoot /> : <List isLoading />;
  }

  const setupSection = (
    <SetupSection tools={tools.data} isLoading={tools.isLoading} onChange={refreshAll} globalActions={globalActions} />
  );

  return (
    <List
      isLoading={tools.isLoading || saved.isLoading || discovery.isLoading || attached.isLoading}
      searchBarPlaceholder="Search devices"
    >
      {!adb && setupSection}

      <List.Section title="My Devices" subtitle={entries.length ? undefined : "None yet: pick one below"}>
        {entries.map((entry) => {
          const state = states[addressOf(entry)];
          const isDefault = entry.id === current?.id;
          return (
            <List.Item
              key={entry.id}
              icon={{ source: kindIcon(entry.kind), tintColor: state === "device" ? Color.Green : undefined }}
              title={entry.name}
              subtitle={entry.usb ? "USB" : addressOf(entry)}
              keywords={[entry.host, entry.model ?? ""]}
              accessories={[
                ...(entry.model ? [{ text: entry.model }] : []),
                ...(state === "device" ? [{ tag: { value: "Connected", color: Color.Green } }] : []),
                ...(state === "unauthorized" ? [{ tag: { value: "Allow on Device", color: Color.Orange } }] : []),
                ...(isDefault ? [{ tag: { value: "Default", color: Color.Blue } }] : []),
              ]}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    {adb && (
                      <Action.Push
                        title="Install APK File…"
                        icon={Icon.Download}
                        target={<InstallForm adb={adb} entry={entry} />}
                      />
                    )}
                    {!isDefault && (
                      <Action
                        title="Set as Default Device"
                        icon={Icon.Star}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                        onAction={async () => {
                          await setDefaultDevice(entry.id);
                          refreshSaved();
                          await showToast({
                            style: Toast.Style.Success,
                            title: `${entry.name} is now the default device`,
                          });
                        }}
                      />
                    )}
                    {adb && !entry.usb && (
                      <Action
                        title="Reconnect"
                        icon={Icon.Plug}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                        onAction={() => reconnect(entry)}
                      />
                    )}
                    <Action.Push
                      title="Rename…"
                      icon={Icon.Pencil}
                      shortcut={Keyboard.Shortcut.Common.Edit}
                      target={<RenameForm entry={entry} onSaved={refreshSaved} />}
                    />
                    <Action.CopyToClipboard
                      title={entry.usb ? "Copy Serial Number" : "Copy Address"}
                      content={addressOf(entry)}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                    <Action
                      title="Remove Device"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={async () => {
                        const confirmed = await confirmAlert({
                          title: `Remove ${entry.name}?`,
                          message: "You'll need to connect and save it again to install on it.",
                          primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
                        });
                        if (!confirmed) return;
                        await removeDevice(entry.id);
                        refreshSaved();
                        await showToast({ style: Toast.Style.Success, title: `Removed ${entry.name}` });
                      }}
                    />
                  </ActionPanel.Section>
                  {globalActions}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>

      {attached.error && !attached.isLoading && (
        <List.Section title="Connected by USB">
          <List.Item
            icon={{ source: Icon.Warning, tintColor: Color.Red }}
            title="Couldn't list USB devices"
            subtitle={attached.error.message}
            actions={
              <ActionPanel>
                <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => attached.revalidate()} />
                {globalActions}
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {usbDevices.length > 0 && (
        <List.Section title="Connected by USB">
          {usbDevices.map((device) => (
            <List.Item
              key={device.serial}
              icon={Icon.Mobile}
              title={device.model ?? device.serial}
              subtitle={device.serial}
              accessories={[
                device.state === "device"
                  ? { tag: { value: "Ready", color: Color.Green } }
                  : { tag: { value: "Allow on Device", color: Color.Orange } },
              ]}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <Action title="Save Device" icon={Icon.Plug} onAction={() => saveUsb(device)} />
                    <Action.CopyToClipboard
                      title="Copy Serial Number"
                      content={device.serial}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  </ActionPanel.Section>
                  {globalActions}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}

      <List.Section
        title="Found on Network"
        subtitle={discovery.isLoading ? "Scanning…" : discovery.error ? "Scan failed" : undefined}
      >
        {discovery.error && !discovery.isLoading && (
          <List.Item
            icon={{ source: Icon.Warning, tintColor: Color.Red }}
            title="Couldn't scan the network"
            subtitle={discovery.error.message}
            actions={<ActionPanel>{globalActions}</ActionPanel>}
          />
        )}
        {!discovery.isLoading && !discovery.error && found.length === 0 && (
          <List.Item
            icon={Icon.MagnifyingGlass}
            title="No other Android devices found"
            subtitle="Is the device on and on this network? Add it by address with ⌘N"
            actions={<ActionPanel>{globalActions}</ActionPanel>}
          />
        )}
        {found.map((device) => (
          <List.Item
            key={device.host}
            icon={kindIcon(device.kind)}
            title={device.name ?? device.host}
            subtitle={device.adbPort ? `${device.host}:${device.adbPort}` : device.host}
            keywords={[device.host, device.model ?? ""]}
            accessories={[
              ...(device.model ? [{ text: device.model }] : []),
              device.adbPort
                ? { tag: { value: "ADB On", color: Color.Green } }
                : {
                    tag: { value: "Debugging Off", color: Color.Orange },
                    tooltip: "Turn on USB/network debugging on the device, then rescan",
                  },
            ]}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  {device.adbPort ? (
                    <Action title="Connect and Save" icon={Icon.Plug} onAction={() => connect(device)} />
                  ) : (
                    <>
                      <Action.Push title="Show Setup Guide" icon={Icon.QuestionMark} target={<SetupGuide />} />
                      <Action title="Try Connecting Anyway" icon={Icon.Plug} onAction={() => connect(device)} />
                    </>
                  )}
                  <Action.CopyToClipboard
                    title="Copy Address"
                    content={device.host}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </ActionPanel.Section>
                {globalActions}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      {adb && setupSection}
    </List>
  );
}

function kindIcon(kind?: DeviceKind): Icon {
  switch (kind) {
    case "tv":
      return Icon.Monitor;
    case "watch":
      return Icon.Clock;
    case "car":
      return Icon.Car;
    default:
      return Icon.Mobile;
  }
}

function SetupSection(props: {
  tools?: ToolStatus;
  isLoading: boolean;
  onChange: () => void;
  globalActions: ReactNode;
}) {
  const { tools, isLoading, onChange, globalActions } = props;
  if (!tools) return null;
  const { adb, brew, adbError } = tools;

  return (
    <List.Section title="Setup">
      {!adb && (
        <List.Item
          icon={{
            source: brew ? Icon.CheckCircle : Icon.XMarkCircle,
            tintColor: brew ? Color.Green : Color.Red,
          }}
          title="Homebrew"
          subtitle={brew ?? "Needed to install ADB"}
          accessories={[{ text: brew ? "Installed" : "Not installed" }]}
          actions={
            <ActionPanel>
              {!brew && (
                <Action
                  title="Install Homebrew in Terminal"
                  icon={Icon.Terminal}
                  onAction={() => openInTerminal(HOMEBREW_INSTALL_COMMAND)}
                />
              )}
              <Action.OpenInBrowser title="Open Homebrew Website" url="https://brew.sh" />
              {!brew && (
                <Action.CopyToClipboard
                  title="Copy Install Command"
                  content={HOMEBREW_INSTALL_COMMAND}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
              )}
              <Action
                title="Check Again"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={onChange}
              />
            </ActionPanel>
          }
        />
      )}
      <List.Item
        icon={{
          source: adb ? Icon.CheckCircle : Icon.XMarkCircle,
          tintColor: adb ? Color.Green : Color.Red,
        }}
        title="ADB"
        subtitle={adb ? adb.version : (adbError ?? (isLoading ? "Checking…" : "Not installed"))}
        accessories={[{ text: adb?.path ?? (brew ? "Install with Homebrew" : "Install Homebrew first") }]}
        actions={
          <ActionPanel>
            {!adb && brew && !adbError && (
              <Action
                title="Install ADB with Homebrew"
                icon={Icon.Download}
                onAction={() => installAdbWithBrew(brew, onChange)}
              />
            )}
            {!adb && !brew && !adbError && (
              <Action
                title="Install Homebrew in Terminal"
                icon={Icon.Terminal}
                onAction={() => openInTerminal(HOMEBREW_INSTALL_COMMAND)}
              />
            )}
            {adbError && (
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            )}
            {!adb && brew && (
              <Action
                title="Install ADB in Terminal"
                icon={Icon.Terminal}
                onAction={() => openInTerminal(ADB_INSTALL_COMMAND)}
              />
            )}
            {!adb && (
              <Action.CopyToClipboard
                title="Copy Install Command"
                content={ADB_INSTALL_COMMAND}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            )}
            {adb && <Action.CopyToClipboard title="Copy ADB Path" content={adb.path} />}
            {!adbError && (
              <Action title="Set ADB Path in Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            )}
            <Action
              title="Check Again"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onChange}
            />
          </ActionPanel>
        }
      />
      <List.Item
        icon={Icon.QuestionMark}
        title="Turn On Debugging on the Device"
        subtitle="One-time setup on the device"
        actions={
          <ActionPanel>
            <Action.Push title="Show Setup Guide" icon={Icon.QuestionMark} target={<SetupGuide />} />
            {globalActions}
          </ActionPanel>
        }
      />
    </List.Section>
  );
}
