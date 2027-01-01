import * as path from "node:path";
import { pathToFileURL } from "node:url";

export type VoyagerChannel = "prod" | "proddebug" | "dev";

export type VoyagerAddress = {
  channel: VoyagerChannel;
  scheme: string;
  bundleId: string;
  socketPath: string;
};

type ChannelSpec = {
  scheme: string;
  bundleId: string;
  storageDir: string;
  socketName: string;
};

// Per-channel app link scheme, bundle id, and storage location follow the transport section of the plugin_request_bridge doc.
const CHANNELS: Record<VoyagerChannel, ChannelSpec> = {
  prod: { scheme: "voyager", bundleId: "fm.voyager.Voyager", storageDir: "Voyager", socketName: "voyager.sock" },
  proddebug: {
    scheme: "voyager-proddebug",
    bundleId: "fm.voyager.Voyager-proddebug",
    storageDir: "Voyager",
    socketName: "voyager-proddebug.sock",
  },
  dev: {
    scheme: "voyager-dev",
    bundleId: "fm.voyager.Voyager.dev",
    storageDir: "Voyager-Dev",
    socketName: "voyager-dev.sock",
  },
};

/** Every build uses prod. Only a development build can switch to an internal channel named by the override. */
export function resolveChannel(isDevelopment: boolean, override: string | undefined): VoyagerChannel {
  if (!isDevelopment) return "prod";
  const value = override?.trim();
  return value === "dev" || value === "proddebug" ? value : "prod";
}

export function resolveAddress(channel: VoyagerChannel, homeDir: string): VoyagerAddress {
  const spec = CHANNELS[channel];
  return {
    channel,
    scheme: spec.scheme,
    bundleId: spec.bundleId,
    socketPath: path.join(homeDir, "Library", "Application Support", spec.storageDir, "Plugins", spec.socketName),
  };
}

/** App link that opens a file or folder. Files and packages use reveal to be selected in their parent folder. */
export function openLink(address: VoyagerAddress, filePath: string, reveal: boolean): string {
  const fileUrl = pathToFileURL(filePath);
  const base = `${address.scheme}://open?url=${encodeURIComponent(fileUrl.href)}`;
  return reveal ? `${base}&mode=reveal` : base;
}
