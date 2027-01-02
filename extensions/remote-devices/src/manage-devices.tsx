import { useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  closeMainWindow,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { DeviceForm } from "./device-form";
import { isFarhopEnabled } from "./farhop-backend";
import { copySshCommand } from "./farhop-launcher";
import {
  deviceAddress,
  deviceSearchHaystack,
  deviceSummary,
  readDevices,
  removeDevice,
  SavedDevice,
  setDevicePinned,
} from "./devices";
import {
  ConnectionTarget,
  connectToTarget,
  rdpProfileToTarget,
  recentToTarget,
  resolveConnectionTarget,
  savedDeviceToTarget,
  sshConfigHostToTarget,
} from "./launcher";
import { buildSshCommand, protocolLabel, RemoteProtocol } from "./protocols";
import { RdpProfile, readRdpProfiles } from "./rdp-files";
import { clearRecents, readRecents, RecentConnection, removeRecent } from "./recents";
import { readSshConfigHosts, SshConfigHost } from "./ssh-config";

type FilterValue = "all" | "saved" | "rdp" | "ssh" | "recents";

const searchPlaceholder = "Search devices, .rdp profiles, SSH hosts, tags…";

function loadErrorDescription(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message : fallback;
}

function iconForProtocol(protocol: RemoteProtocol): Icon {
  switch (protocol) {
    case "rdp":
      return Icon.Monitor;
    case "rustdesk":
      return Icon.AppWindow;
    case "anydesk":
      return Icon.AppWindowGrid3x3;
    case "ssh":
      return Icon.Terminal;
    case "vnc":
      return Icon.Desktop;
    case "url":
      return Icon.Link;
  }
}

function colorForProtocol(protocol: RemoteProtocol): Color {
  switch (protocol) {
    case "rdp":
      return Color.Blue;
    case "rustdesk":
      return Color.Purple;
    case "anydesk":
      return Color.Red;
    case "ssh":
      return Color.Green;
    case "vnc":
      return Color.Orange;
    case "url":
      return Color.Magenta;
  }
}

export default function Command() {
  const [filter, setFilter] = useState<FilterValue>("all");
  const prefs = getPreferenceValues<Preferences>();
  const { rdpFolder, includeSshConfig } = prefs;
  const farhop = isFarhopEnabled(prefs);
  const sshEnabled = includeSshConfig !== false;

  const devicesState = usePromise(readDevices, [], {
    failureToastOptions: { title: "Could Not Load Devices" },
  });
  const recentsState = usePromise(readRecents, [], {
    failureToastOptions: { title: "Could Not Load Recents" },
  });
  const rdpProfilesState = usePromise((folder?: string) => readRdpProfiles(folder), [rdpFolder], {
    failureToastOptions: { title: "Could Not Read .rdp Folder" },
  });
  const sshHostsState = usePromise(readSshConfigHosts, [sshEnabled], {
    failureToastOptions: { title: "Could Not Load SSH Hosts" },
  });

  const devices = devicesState.data ?? [];
  const recents = recentsState.data ?? [];
  const rdpProfiles = rdpProfilesState.data ?? [];
  const sshHosts = sshHostsState.data ?? [];

  const isLoading =
    devicesState.isLoading || recentsState.isLoading || rdpProfilesState.isLoading || sshHostsState.isLoading;

  const showSaved = filter === "all" || filter === "saved";
  const showRdp = filter === "all" || filter === "rdp";
  const showSsh = filter === "all" || filter === "ssh";
  const showRecents = filter === "all" || filter === "recents";

  const hasAnyItem =
    (showSaved && devices.length > 0) ||
    (showRdp && rdpProfiles.length > 0) ||
    (showSsh && sshHosts.length > 0) ||
    (showRecents && recents.length > 0);

  async function revalidateAll() {
    await Promise.all([
      devicesState.revalidate(),
      recentsState.revalidate(),
      rdpProfilesState.revalidate(),
      sshHostsState.revalidate(),
    ]);
  }

  async function revalidateStorage() {
    await Promise.all([devicesState.revalidate(), recentsState.revalidate()]);
  }

  async function runUpdate(update: () => Promise<void>, failureTitle: string) {
    try {
      await update();
    } catch (caught) {
      await showFailureToast(caught, { title: failureTitle });
      return;
    }
    await revalidateStorage();
  }

  async function launch(target: ConnectionTarget, protocolOverride?: RemoteProtocol) {
    const protocol = protocolOverride ?? target.protocol;
    const resolved =
      !farhop && (target.protocol === "ssh" || target.sshAlias)
        ? resolveConnectionTarget(target, protocol, sshEnabled ? sshHosts : [])
        : target;
    if (await connectToTarget(resolved, protocolOverride)) {
      await revalidateStorage();
      await closeMainWindow();
    }
  }

  async function confirmClearRecents() {
    const confirmed = await confirmAlert({
      title: "Clear Recents?",
      message: farhop
        ? "Remove all recent connections from Farhop and this extension."
        : "Remove every recent connection recorded by this extension.",
      primaryAction: {
        title: "Clear Recents",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    await runUpdate(clearRecents, "Could Not Clear Recents");
  }

  async function confirmRemoveDevice(device: SavedDevice) {
    const confirmed = await confirmAlert({
      title: `Remove ${device.nickname}?`,
      message: "This removes the saved shortcut from this computer.",
      primaryAction: {
        title: "Remove Device",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    await runUpdate(() => removeDevice(device.nickname, device.farhopId), "Could Not Remove Device");
  }

  async function confirmRemoveRecent(recent: RecentConnection) {
    const confirmed = await confirmAlert({
      title: `Remove ${recent.label} from Recents?`,
      message: "This removes the connection from your recent history.",
      primaryAction: {
        title: "Remove from Recents",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    await runUpdate(() => removeRecent(recent.key), "Could Not Update Recents");
  }

  const addDeviceAction = (
    <Action.Push
      title="Add Device"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<DeviceForm mode="add" onSave={revalidateStorage} />}
    />
  );

  const refreshAction = (
    <Action
      title="Refresh Lists"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidateAll}
    />
  );

  function protocolActions(target: ConnectionTarget, primary: RemoteProtocol) {
    const host = target.host;
    const sshDestination = target.sshAlias ?? host;
    const sshCmd =
      !farhop && sshDestination
        ? buildSshCommand(sshDestination, {
            username: target.username,
            port: target.port,
          })
        : undefined;

    return (
      <>
        <Action
          title={`Connect Using ${protocolLabel(primary)}`}
          icon={iconForProtocol(primary)}
          onAction={() => launch(target, primary)}
        />
        {primary !== "rdp" && (host || target.rdpFile) && (
          <Action title="Connect Using RDP" icon={Icon.Monitor} onAction={() => launch(target, "rdp")} />
        )}
        {primary !== "rustdesk" && (target.rustdeskId || host) && (
          <Action title="Connect Using RustDesk" icon={Icon.AppWindow} onAction={() => launch(target, "rustdesk")} />
        )}
        {primary !== "anydesk" && target.anydeskId && (
          <Action
            title="Connect Using AnyDesk"
            icon={Icon.AppWindowGrid3x3}
            onAction={() => launch(target, "anydesk")}
          />
        )}
        {primary !== "ssh" && (target.sshAlias || host) && (
          <Action title="Connect Using SSH" icon={Icon.Terminal} onAction={() => launch(target, "ssh")} />
        )}
        {primary !== "vnc" && host && (
          <Action title="Connect Using VNC" icon={Icon.Desktop} onAction={() => launch(target, "vnc")} />
        )}
        {primary !== "url" && target.customUrl && (
          <Action title="Open Custom URL" icon={Icon.Link} onAction={() => launch(target, "url")} />
        )}
        {farhop && sshDestination && (
          <Action
            title="Copy SSH Command"
            icon={Icon.Clipboard}
            onAction={() => copySshCommand(target)}
            shortcut={{
              macOS: { modifiers: ["cmd", "opt"], key: "s" },
              Windows: { modifiers: ["ctrl", "alt"], key: "s" },
            }}
          />
        )}
        {sshCmd && (
          <Action.CopyToClipboard
            title="Copy SSH Command"
            content={sshCmd}
            shortcut={{
              macOS: { modifiers: ["cmd", "opt"], key: "s" },
              Windows: { modifiers: ["ctrl", "alt"], key: "s" },
            }}
          />
        )}
      </>
    );
  }

  function savedDeviceActions(device: SavedDevice) {
    const target = savedDeviceToTarget(device);
    const copyValue = deviceAddress(device);
    return (
      <ActionPanel>
        <ActionPanel.Section>
          {protocolActions(target, device.protocol)}
          {copyValue && (
            <Action.CopyToClipboard title="Copy Address" content={copyValue} shortcut={Keyboard.Shortcut.Common.Copy} />
          )}
          <Action.CopyToClipboard
            title="Copy Nickname"
            content={device.nickname}
            shortcut={Keyboard.Shortcut.Common.CopyName}
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          <Action.Push
            title="Edit Device"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={<DeviceForm mode="edit" initial={device} onSave={revalidateStorage} />}
          />
          <Action
            title={device.pinned ? "Unpin Device" : "Pin Device"}
            icon={device.pinned ? Icon.PinDisabled : Icon.Pin}
            shortcut={Keyboard.Shortcut.Common.Pin}
            onAction={() =>
              runUpdate(
                () => setDevicePinned(device.nickname, !device.pinned, device.farhopId),
                "Could Not Update Device",
              )
            }
          />
          <Action
            title="Remove Device"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => confirmRemoveDevice(device)}
          />
          {addDeviceAction}
          {refreshAction}
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  function rdpProfileActions(profile: RdpProfile) {
    const target = rdpProfileToTarget(profile);
    return (
      <ActionPanel>
        <ActionPanel.Section>
          {protocolActions(target, "rdp")}
          <Action.ShowInFinder path={profile.filePath} />
          <Action.CopyToClipboard
            title="Copy Profile Path"
            content={profile.filePath}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          <Action.Push
            title="Save as Device"
            icon={Icon.Bookmark}
            shortcut={Keyboard.Shortcut.Common.Save}
            target={
              <DeviceForm
                mode="add"
                seed={{
                  nickname: profile.name,
                  protocol: "rdp",
                  host: profile.host,
                  port: profile.port,
                  username: profile.username,
                  rdpFile: profile.filePath,
                }}
                onSave={revalidateStorage}
              />
            }
          />
          {addDeviceAction}
          {refreshAction}
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  function sshHostActions(entry: SshConfigHost) {
    const target = sshConfigHostToTarget(entry);
    return (
      <ActionPanel>
        <ActionPanel.Section>
          {protocolActions(target, "ssh")}
          <Action.CopyToClipboard title="Copy Host" content={entry.host} shortcut={Keyboard.Shortcut.Common.Copy} />
          <Action.CopyToClipboard
            title="Copy Alias"
            content={entry.alias}
            shortcut={Keyboard.Shortcut.Common.CopyName}
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          <Action.Push
            title="Save as Device"
            icon={Icon.Bookmark}
            shortcut={Keyboard.Shortcut.Common.Save}
            target={
              <DeviceForm
                mode="add"
                seed={{
                  nickname: entry.alias,
                  protocol: "ssh",
                  host: entry.alias,
                  port: entry.port,
                  username: entry.username,
                }}
                onSave={revalidateStorage}
              />
            }
          />
          {addDeviceAction}
          {refreshAction}
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  function recentActions(recent: RecentConnection) {
    const target = recentToTarget(recent);
    return (
      <ActionPanel>
        <ActionPanel.Section>
          {protocolActions(target, recent.protocol)}
          <Action.CopyToClipboard
            title="Copy Target"
            content={recent.target}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        </ActionPanel.Section>
        <ActionPanel.Section>
          <Action.Push
            title="Save as Device"
            icon={Icon.Bookmark}
            shortcut={Keyboard.Shortcut.Common.Save}
            target={
              <DeviceForm
                mode="add"
                seed={{
                  nickname: recent.label,
                  protocol: recent.protocol,
                  host: recent.protocol === "ssh" ? (recent.sshAlias ?? recent.host) : recent.host,
                  port: recent.port,
                  username: recent.username,
                  rdpFile: recent.rdpFile,
                  rustdeskId: recent.rustdeskId,
                  anydeskId: recent.anydeskId,
                  customUrl: recent.customUrl,
                }}
                onSave={revalidateStorage}
              />
            }
          />
          <Action
            title="Remove from Recents"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => confirmRemoveRecent(recent)}
          />
          <Action
            title="Clear Recents"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.RemoveAll}
            onAction={confirmClearRecents}
          />
          {addDeviceAction}
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  if (devicesState.error) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder={searchPlaceholder}>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Load Devices"
          description={loadErrorDescription(devicesState.error, "Try loading your saved remote devices again.")}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidateAll} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const sourceErrors = {
    rdp: {
      error: rdpProfilesState.error,
      title: "Could Not Read .rdp Folder",
      fallback: "Check the .rdp Files Folder preference and try again.",
      retry: rdpProfilesState.revalidate,
    },
    ssh: {
      error: sshEnabled ? sshHostsState.error : undefined,
      title: "Could Not Load SSH Hosts",
      fallback: "Try loading your SSH config hosts again.",
      retry: sshHostsState.revalidate,
    },
    recents: {
      error: recentsState.error,
      title: "Could Not Load Recents",
      fallback: "Try loading recent connections again.",
      retry: recentsState.revalidate,
    },
  };
  const sourceError = filter === "all" || filter === "saved" ? undefined : sourceErrors[filter];
  if (sourceError?.error) {
    return (
      <List
        isLoading={isLoading}
        searchBarPlaceholder={searchPlaceholder}
        searchBarAccessory={
          <List.Dropdown
            tooltip="Filter Source"
            value={filter}
            onChange={(nextValue) => setFilter(nextValue as FilterValue)}
          >
            <List.Dropdown.Item value="all" title="All" />
            <List.Dropdown.Item value="saved" title="Saved Devices" />
            <List.Dropdown.Item value="rdp" title=".rdp Profiles" />
            <List.Dropdown.Item value="ssh" title="SSH Config" />
            <List.Dropdown.Item value="recents" title="Recents" />
          </List.Dropdown>
        }
      >
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={sourceError.title}
          description={loadErrorDescription(sourceError.error, sourceError.fallback)}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => sourceError.retry()} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const emptyTitle =
    filter === "rdp" && !rdpFolder?.trim()
      ? "No .rdp Folder Configured"
      : filter === "ssh" && !sshEnabled
        ? "SSH Config Listing Disabled"
        : hasAnyItem
          ? "No Matching Devices"
          : "No Devices Yet";

  const emptyDescription =
    filter === "rdp" && !rdpFolder?.trim()
      ? "Set .rdp Files Folder in extension preferences to auto-list profiles."
      : filter === "ssh" && !sshEnabled
        ? "Turn on SSH Config Hosts in extension preferences to list hosts from ~/.ssh/config."
        : hasAnyItem
          ? undefined
          : "Add a saved device for RDP, RustDesk, AnyDesk, SSH, VNC, or a custom remote URL.";

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={searchPlaceholder}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter Source"
          value={filter}
          onChange={(nextValue) => setFilter(nextValue as FilterValue)}
        >
          <List.Dropdown.Item value="all" title="All" />
          <List.Dropdown.Item value="saved" title="Saved Devices" />
          <List.Dropdown.Item value="rdp" title=".rdp Profiles" />
          <List.Dropdown.Item value="ssh" title="SSH Config" />
          <List.Dropdown.Item value="recents" title="Recents" />
        </List.Dropdown>
      }
    >
      {!isLoading && (
        <List.EmptyView
          icon={hasAnyItem ? Icon.MagnifyingGlass : Icon.Monitor}
          title={emptyTitle}
          description={emptyDescription}
          actions={
            <ActionPanel>
              {addDeviceAction}
              {refreshAction}
            </ActionPanel>
          }
        />
      )}

      {showSaved && devices.length > 0 && (
        <List.Section title="Saved Devices" subtitle={`${devices.length}`}>
          {devices.map((device) => {
            const protocolColor = colorForProtocol(device.protocol);
            const accessories: List.Item.Accessory[] = [
              {
                tag: {
                  value: protocolLabel(device.protocol),
                  color: protocolColor,
                },
              },
            ];
            if (device.tag) accessories.push({ tag: { value: device.tag } });
            if (device.pinned) {
              accessories.push({ icon: Icon.Pin, tooltip: "Pinned" });
            }

            return (
              <List.Item
                key={`device:${device.farhopId ?? device.nickname}`}
                id={`device:${device.farhopId ?? device.nickname}`}
                title={device.nickname}
                subtitle={deviceSummary(device)}
                icon={{
                  source: iconForProtocol(device.protocol),
                  tintColor: protocolColor,
                }}
                keywords={deviceSearchHaystack(device)}
                accessories={accessories}
                actions={savedDeviceActions(device)}
              />
            );
          })}
        </List.Section>
      )}

      {showRdp && rdpProfiles.length > 0 && (
        <List.Section title=".rdp Profiles" subtitle={`${rdpProfiles.length}`}>
          {rdpProfiles.map((profile) => (
            <List.Item
              key={`rdp:${profile.filePath}`}
              id={`rdp:${profile.filePath}`}
              title={profile.name}
              subtitle={profile.host ?? profile.filePath}
              icon={{ source: Icon.Monitor, tintColor: Color.Blue }}
              keywords={[profile.name, profile.host ?? "", profile.username ?? "", "rdp", "windows app"].filter(
                Boolean,
              )}
              accessories={[{ tag: { value: "RDP", color: Color.Blue } }]}
              actions={rdpProfileActions(profile)}
            />
          ))}
        </List.Section>
      )}

      {showSsh && sshHosts.length > 0 && (
        <List.Section title="SSH Config" subtitle={`${sshHosts.length}`}>
          {sshHosts.map((entry) => {
            const subtitle = entry.username
              ? `${entry.username}@${entry.host}${entry.port ? `:${entry.port}` : ""}`
              : `${entry.host}${entry.port ? `:${entry.port}` : ""}`;
            return (
              <List.Item
                key={`ssh:${entry.alias}`}
                id={`ssh:${entry.alias}`}
                title={entry.alias}
                subtitle={subtitle}
                icon={{ source: Icon.Terminal, tintColor: Color.Green }}
                keywords={[entry.alias, entry.host, entry.username ?? "", "ssh"].filter(Boolean)}
                accessories={[{ tag: { value: "SSH", color: Color.Green } }]}
                actions={sshHostActions(entry)}
              />
            );
          })}
        </List.Section>
      )}

      {showRecents && recents.length > 0 && (
        <List.Section title="Recents" subtitle={`${recents.length}`}>
          {recents.map((recent) => (
            <List.Item
              key={recent.key}
              id={recent.key}
              title={recent.label}
              subtitle={recent.target}
              icon={Icon.Clock}
              keywords={[recent.label, recent.target, recent.protocol, protocolLabel(recent.protocol)]}
              accessories={[
                {
                  tag: {
                    value: protocolLabel(recent.protocol),
                    color: colorForProtocol(recent.protocol),
                  },
                },
              ]}
              actions={recentActions(recent)}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
