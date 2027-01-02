import { closeMainWindow, getPreferenceValues, LaunchProps, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { findDeviceByNickname, readDevices } from "./devices";
import { isFarhopEnabled } from "./farhop-backend";
import { connectFarhopQuery } from "./farhop-launcher";
import {
  ConnectionTarget,
  connectToTarget,
  rdpProfileToTarget,
  resolveConnectionTarget,
  savedDeviceToTarget,
  sshConfigHostToTarget,
} from "./launcher";
import { detectDirectQuery, normalizeProtocol } from "./protocols";
import { findRdpProfileByName, readRdpProfiles } from "./rdp-files";
import { findSshConfigHost, readSshConfigHosts, SshConfigHost } from "./ssh-config";

export default async function Command({
  arguments: { query, protocol },
}: LaunchProps<{ arguments: Arguments.ConnectDevice }>) {
  const protocolOverride = normalizeProtocol(protocol);
  if (protocol?.trim() && !protocolOverride) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Unknown Protocol",
      message: "Choose rdp, rustdesk, anydesk, ssh, vnc, or url.",
    });
    return;
  }

  const prefs = getPreferenceValues<Preferences>();
  if (isFarhopEnabled(prefs)) {
    if (await connectFarhopQuery(query, protocolOverride)) await closeMainWindow();
    return;
  }

  let savedDevices;
  try {
    savedDevices = await readDevices();
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Load Saved Devices" });
    return;
  }

  let target: ConnectionTarget | undefined;

  const saved = findDeviceByNickname(savedDevices, query);
  if (saved) {
    target = savedDeviceToTarget(saved);
  }

  let rdpFolderError: unknown;
  if (!target) {
    try {
      const profiles = await readRdpProfiles(prefs.rdpFolder);
      const profile = findRdpProfileByName(profiles, query);
      if (profile) {
        target = rdpProfileToTarget(profile);
      }
    } catch (error) {
      rdpFolderError = error;
    }
  }

  let sshHosts: SshConfigHost[] | undefined = prefs.includeSshConfig === false ? [] : undefined;
  if (!target && !sshHosts) {
    sshHosts = await readSshConfigHosts();
    const sshHost = findSshConfigHost(sshHosts, query);
    if (sshHost) {
      target = sshConfigHostToTarget(sshHost);
    }
  }

  let directPort: number | undefined;
  let fromDirectQuery = false;
  if (!target) {
    target = detectDirectQuery(query, protocolOverride);
    directPort = target?.port;
    fromDirectQuery = Boolean(target);
  }

  if (!target) {
    if (rdpFolderError) {
      await showFailureToast(rdpFolderError, {
        title: "Could Not Read .rdp Folder",
      });
      return;
    }
    await showToast({
      style: Toast.Style.Failure,
      title: "Device Not Found",
      message: "Enter a saved nickname, .rdp profile name, SSH config host, remote URL, or host with a protocol.",
    });
    return;
  }

  const launchProtocol = protocolOverride ?? target.protocol;
  if ((target.protocol === "ssh" || fromDirectQuery) && ["rdp", "vnc", "rustdesk"].includes(launchProtocol)) {
    sshHosts ??= prefs.includeSshConfig === false ? [] : await readSshConfigHosts();
    target = resolveConnectionTarget(target, launchProtocol, sshHosts, directPort);
  }

  if (await connectToTarget(target, protocolOverride)) {
    await closeMainWindow();
  }
}
