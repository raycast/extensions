import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { environment, getPreferenceValues, open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { SavedDevice } from "./devices-logic";
import {
  buildAnyDeskUrl,
  buildRdpFileContent,
  buildRustDeskUrl,
  buildSshUrl,
  buildVncUrl,
  formatHostForAuthority,
  isValidHost,
  normalizeAnyDeskTarget,
  normalizeCustomUrl,
  normalizeRustDeskTarget,
  RemoteProtocol,
  RustDeskUriStyle,
  splitHostAndPort,
} from "./protocols";
import { RdpProfile } from "./rdp-files";
import { recordRecent, RecentConnection } from "./recents";
import { findSshConfigHost, SshConfigHost } from "./ssh-config-logic";

export type ConnectionTarget = {
  label: string;
  protocol: RemoteProtocol;
  host?: string;
  port?: number;
  username?: string;
  rdpFile?: string;
  rustdeskId?: string;
  anydeskId?: string;
  customUrl?: string;
  sshAlias?: string;
};

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function slugifyLabel(label: string): string {
  const cleaned = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (cleaned || "connection").slice(0, 64);
}

export async function writeCachedRdpFile(
  label: string,
  options: { host: string; port?: number; username?: string },
): Promise<string> {
  const content = buildRdpFileContent(options);
  const cacheDir = path.join(environment.supportPath, "rdp-cache");
  await mkdir(cacheDir, { recursive: true });
  const filePath = path.join(cacheDir, `${slugifyLabel(label)}.rdp`);
  await writeFile(filePath, content, "utf8");
  return filePath;
}

function getRustDeskStyle(prefs: Preferences): RustDeskUriStyle {
  return prefs.rustdeskUriStyle === "direct" ? "direct" : "connection-new";
}

function rustdeskLaunchTarget(target: ConnectionTarget): string | undefined {
  const base = normalizeRustDeskTarget(target.rustdeskId ?? target.host);
  if (!base) return undefined;
  if (/^\d{6,12}$/.test(base) || !target.port) return base;

  const parsed = splitHostAndPort(base);
  if (!parsed || parsed.port) return base;
  return formatHostForAuthority(parsed.host, target.port);
}

export function savedDeviceToTarget(device: SavedDevice): ConnectionTarget {
  return {
    label: device.nickname,
    protocol: device.protocol,
    host: device.host,
    port: device.port,
    username: device.username,
    rdpFile: device.rdpFile,
    rustdeskId: device.rustdeskId,
    anydeskId: device.anydeskId,
    customUrl: device.customUrl,
  };
}

export function rdpProfileToTarget(profile: RdpProfile): ConnectionTarget {
  return {
    label: profile.name,
    protocol: "rdp",
    host: profile.host,
    port: profile.port,
    username: profile.username,
    rdpFile: profile.filePath,
  };
}

export function sshConfigHostToTarget(entry: SshConfigHost): ConnectionTarget {
  return {
    label: entry.alias,
    protocol: "ssh",
    host: entry.host,
    port: entry.port,
    username: entry.username,
    sshAlias: entry.alias,
  };
}

export function resolveConnectionTarget(
  target: ConnectionTarget,
  protocol: RemoteProtocol,
  sshHosts: SshConfigHost[],
): ConnectionTarget {
  if (protocol === "ssh" || protocol === "anydesk" || protocol === "url") {
    return target;
  }

  const lookup = target.sshAlias ?? target.host;
  if (!lookup) return target;

  const match = findSshConfigHost(sshHosts, lookup);
  if (!match) return target;

  const hostIsAlias =
    Boolean(target.sshAlias) ||
    (target.host !== undefined && target.host.toLowerCase() === match.alias.toLowerCase()) ||
    (target.host !== undefined && !isValidHost(target.host));
  if (!hostIsAlias) return target;

  return {
    ...target,
    host: match.host,
    port: undefined,
    username: target.username ?? match.username,
  };
}

export function recentToTarget(recent: RecentConnection): ConnectionTarget {
  return {
    label: recent.label,
    protocol: recent.protocol,
    host: recent.host,
    port: recent.port,
    username: recent.username,
    rdpFile: recent.rdpFile,
    rustdeskId: recent.rustdeskId,
    anydeskId: recent.anydeskId,
    customUrl: recent.customUrl,
  };
}

function computeRecentKeyTarget(protocol: RemoteProtocol, target: ConnectionTarget): string {
  const host = target.host && target.port ? formatHostForAuthority(target.host, target.port) : target.host;
  switch (protocol) {
    case "rdp":
      return target.rdpFile ?? host ?? target.label;
    case "rustdesk":
      return target.rustdeskId ?? target.host ?? target.label;
    case "anydesk":
      return target.anydeskId ?? target.label;
    case "ssh": {
      const sshHost = target.sshAlias
        ? target.port
          ? formatHostForAuthority(target.sshAlias, target.port)
          : target.sshAlias
        : host;
      return target.username && sshHost ? `${target.username}@${sshHost}` : (sshHost ?? target.label);
    }
    case "vnc":
      return target.username && host ? `${target.username}@${host}` : (host ?? target.label);
    case "url":
      return target.customUrl ?? target.label;
  }
}

export async function connectToTarget(target: ConnectionTarget, protocolOverride?: RemoteProtocol): Promise<boolean> {
  const protocol = protocolOverride ?? target.protocol;
  const prefs = getPreferenceValues<Preferences>();

  try {
    switch (protocol) {
      case "rdp": {
        if (target.rdpFile) {
          if (!(await fileExists(target.rdpFile))) {
            await showFailureToast(new Error(`Profile not found: ${target.rdpFile}`), {
              title: "Could Not Find .rdp File",
            });
            return false;
          }
          await open(target.rdpFile, prefs.rdpApp);
          break;
        }
        if (target.host) {
          const cachedPath = await writeCachedRdpFile(target.label, {
            host: target.host,
            port: target.port,
            username: target.username,
          });
          await open(cachedPath, prefs.rdpApp);
          break;
        }
        await showFailureToast(new Error("Provide a host or .rdp file path for RDP."), { title: "Missing RDP Target" });
        return false;
      }

      case "rustdesk": {
        const rustdeskTarget = rustdeskLaunchTarget(target);
        if (!rustdeskTarget) {
          await showFailureToast(new Error("Provide a RustDesk ID or host address."), {
            title: "Missing RustDesk Target",
          });
          return false;
        }
        await open(buildRustDeskUrl(rustdeskTarget, getRustDeskStyle(prefs)));
        break;
      }

      case "anydesk": {
        const anydeskTarget = normalizeAnyDeskTarget(target.anydeskId);
        if (!anydeskTarget) {
          await showFailureToast(new Error("Provide a valid AnyDesk ID or alias."), {
            title: "Missing AnyDesk Target",
          });
          return false;
        }
        await open(buildAnyDeskUrl(anydeskTarget));
        break;
      }

      case "ssh": {
        const sshHost = target.sshAlias ?? target.host;
        if (!sshHost) {
          await showFailureToast(new Error("Provide a host address for SSH."), {
            title: "Missing SSH Host",
          });
          return false;
        }
        const url = buildSshUrl(sshHost, {
          username: target.username,
          port: target.port,
        });
        await open(url, prefs.sshApp);
        break;
      }

      case "vnc": {
        if (!target.host) {
          await showFailureToast(new Error("Provide a host address for VNC."), {
            title: "Missing VNC Host",
          });
          return false;
        }
        const url = buildVncUrl(target.host, {
          username: target.username,
          port: target.port,
        });
        await open(url, prefs.vncApp);
        break;
      }

      case "url": {
        const customUrl = normalizeCustomUrl(target.customUrl);
        if (!customUrl) {
          await showFailureToast(new Error("Provide a valid remote URL."), {
            title: "Invalid Remote URL",
          });
          return false;
        }
        await open(customUrl);
        break;
      }
    }
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Connect" });
    return false;
  }

  try {
    await recordRecent({
      label: target.label,
      protocol,
      target: computeRecentKeyTarget(protocol, target),
      host: protocol === "ssh" ? (target.sshAlias ?? target.host) : target.host,
      port: target.port,
      username: target.username,
      rdpFile: target.rdpFile,
      rustdeskId: target.rustdeskId,
      anydeskId: target.anydeskId,
      customUrl: target.customUrl,
    });
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Update Recents" });
  }

  return true;
}
