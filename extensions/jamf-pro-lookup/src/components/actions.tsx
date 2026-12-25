import { Action, Icon } from "@raycast/api";
import { computerConsoleUrl, mobileDeviceConsoleUrl } from "../lib/api";

export interface ComputerRef {
  id: string;
  name?: string;
  serialNumber?: string;
  udid?: string;
  username?: string;
  realName?: string;
}

/**
 * The core "read here, act in the console" actions shared by list rows and the
 * detail view. "Open in Jamf Pro" is the deliberate bridge to any action that
 * would change state — this extension never mutates anything itself.
 */
export function CommonActions({ computer }: { computer: ComputerRef }) {
  const url = computerConsoleUrl(computer.id);
  return (
    <>
      <Action.OpenInBrowser
        title="Open in Jamf Pro"
        url={url}
        icon={Icon.Globe}
        shortcut={{ modifiers: ["cmd"], key: "return" }}
      />
      {computer.name ? (
        <Action.CopyToClipboard
          title="Copy Computer Name"
          content={computer.name}
          icon={Icon.Desktop}
          shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
        />
      ) : null}
      {computer.serialNumber ? (
        <Action.CopyToClipboard
          title="Copy Serial Number"
          content={computer.serialNumber}
          icon={Icon.BarCode}
          shortcut={{ modifiers: ["cmd", "shift"], key: "y" }}
        />
      ) : null}
      {computer.udid ? (
        <Action.CopyToClipboard
          title="Copy UDID"
          content={computer.udid}
          icon={Icon.Fingerprint}
          shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
        />
      ) : null}
      {computer.username ? (
        <Action.CopyToClipboard
          title="Copy Username"
          content={computer.username}
          icon={Icon.Person}
        />
      ) : null}
      <Action.CopyToClipboard title="Copy Jamf Pro Link" content={url} icon={Icon.Link} />
    </>
  );
}

export interface MobileRef {
  id: string;
  name?: string;
  serialNumber?: string;
  udid?: string;
  username?: string;
}

/** Shared "open in console / copy" actions for a mobile device. */
export function MobileCommonActions({ device }: { device: MobileRef }) {
  const url = mobileDeviceConsoleUrl(device.id);
  return (
    <>
      <Action.OpenInBrowser
        title="Open in Jamf Pro"
        url={url}
        icon={Icon.Globe}
        shortcut={{ modifiers: ["cmd"], key: "return" }}
      />
      {device.name ? (
        <Action.CopyToClipboard
          title="Copy Device Name"
          content={device.name}
          icon={Icon.Mobile}
          shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
        />
      ) : null}
      {device.serialNumber ? (
        <Action.CopyToClipboard
          title="Copy Serial Number"
          content={device.serialNumber}
          icon={Icon.BarCode}
          shortcut={{ modifiers: ["cmd", "shift"], key: "y" }}
        />
      ) : null}
      {device.udid ? (
        <Action.CopyToClipboard
          title="Copy UDID"
          content={device.udid}
          icon={Icon.Fingerprint}
          shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
        />
      ) : null}
      {device.username ? (
        <Action.CopyToClipboard
          title="Copy Username"
          content={device.username}
          icon={Icon.Person}
        />
      ) : null}
      <Action.CopyToClipboard title="Copy Jamf Pro Link" content={url} icon={Icon.Link} />
    </>
  );
}
