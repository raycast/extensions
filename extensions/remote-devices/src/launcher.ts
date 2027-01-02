import { createHash, randomUUID } from "node:crypto";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { environment, getPreferenceValues, open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { isFarhopEnabled } from "./farhop-backend";
import { connectFarhopTarget } from "./farhop-launcher";
import { isRdpProfilePath, SavedDevice } from "./devices-logic";
import {
  buildAnyDeskUrl,
  buildRdpFileContent,
  buildRustDeskUrl,
  buildSshUrl,
  buildVncUrl,
  formatHostForAuthority,
  normalizeAnyDeskTarget,
  normalizeCustomUrl,
  rustdeskLaunchTarget,
  RemoteProtocol,
  RustDeskUriStyle,
} from "./protocols";
import { RdpProfile } from "./rdp-files";
import { recordRecent, RecentConnection } from "./recents";
import { SshConfigHost } from "./ssh-config-logic";

export type ConnectionTarget = {
  label: string;
  protocol: RemoteProtocol;
  farhopId?: string;
  recentId?: string;
  host?: string;
  port?: number;
  username?: string;
  rdpFile?: string;
  rustdeskId?: string;
  anydeskId?: string;
  customUrl?: string;
  sshAlias?: string;
};

async function readRdpProfileStat(filePath: string): Promise<"missing" | "invalid" | "ok"> {
  if (!isRdpProfilePath(filePath)) return "invalid";
  try {
    const info = await stat(filePath);
    return info.isFile() ? "ok" : "invalid";
  } catch {
    return "missing";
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
  const digest = createHash("sha256").update(content).digest("hex").slice(0, 24);
  const filePath = path.join(cacheDir, `${slugifyLabel(label)}-${digest}.rdp`);
  const temporaryPath = path.join(cacheDir, `${randomUUID()}.tmp`);
  try {
    await writeFile(temporaryPath, content, { mode: 0o600 });
    await rename(temporaryPath, filePath);
  } finally {
    await rm(temporaryPath, { force: true });
  }
  return filePath;
}

function getRustDeskStyle(prefs: Preferences): RustDeskUriStyle {
  return prefs.rustdeskUriStyle === "direct" ? "direct" : "connection-new";
}

export function savedDeviceToTarget(device: SavedDevice): ConnectionTarget {
  return {
    label: device.nickname,
    farhopId: device.farhopId,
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
  directPort?: number,
): ConnectionTarget {
  if (!["rdp", "vnc", "rustdesk"].includes(protocol)) return target;
  if (target.sshAlias) return { ...target, port: directPort };

  const alias = target.host?.toLowerCase();
  const match = sshHosts.find((entry) => entry.alias.toLowerCase() === alias);
  if (!match) return target;

  return {
    ...target,
    host: match.host,
    port: target.protocol === "ssh" ? directPort : (target.port ?? directPort),
    username: target.username ?? match.username,
  };
}

export function recentToTarget(recent: RecentConnection): ConnectionTarget {
  return {
    label: recent.label,
    recentId: recent.key,
    sshAlias: recent.sshAlias,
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
      return rustdeskLaunchTarget(target) ?? target.label;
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
  if (isFarhopEnabled()) return connectFarhopTarget(target, protocolOverride);

  const protocol = protocolOverride ?? target.protocol;
  const prefs = getPreferenceValues<Preferences>();

  try {
    switch (protocol) {
      case "rdp": {
        if (target.rdpFile) {
          const profileState = await readRdpProfileStat(target.rdpFile);
          if (profileState === "invalid") {
            await showFailureToast(new Error("Only .rdp or .rdpw profile files can be opened."), {
              title: "Invalid RDP Profile",
            });
            return false;
          }
          if (profileState === "missing") {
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
      rdpFile: protocol === "rdp" ? target.rdpFile : undefined,
      rustdeskId: protocol === "rustdesk" ? target.rustdeskId : undefined,
      anydeskId: protocol === "anydesk" ? target.anydeskId : undefined,
      customUrl: protocol === "url" ? target.customUrl : undefined,
    });
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Update Recents" });
  }

  return true;
}
