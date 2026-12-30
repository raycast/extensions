import { readdir, readFile } from "fs/promises";
import { homedir } from "os";
import { join } from "path";

export interface Computer {
  id: string;
  /** Jump's id for a computer running Jump Desktop Connect. */
  deviceId?: string;
  name: string;
  path: string;
  host?: string;
  protocol?: string;
  tags: string[];
  lastConnected?: Date;
}

/** 0 and 1 are documented. 2 is what Jump writes for Fluid computers. */
const PROTOCOLS: Record<number, string> = { 0: "RDP", 1: "VNC", 2: "Fluid" };

/** Jump stores dates as seconds since 2001-01-01, the Cocoa reference date. */
const COCOA_EPOCH_SECONDS = 978307200;

export const DEFAULT_FOLDER = "~/Documents/JumpDesktop/Viewer/Servers";

export async function loadComputers(folder: string = DEFAULT_FOLDER): Promise<Computer[]> {
  const root = folder.replace(/^~(?=\/|$)/, homedir());
  const files = (await readdir(root)).filter((file) => file.endsWith(".jump"));
  const computers = await Promise.all(files.map((file) => readComputer(join(root, file))));
  return computers.filter((computer) => computer !== undefined);
}

async function readComputer(path: string): Promise<Computer | undefined> {
  try {
    const data = JSON.parse(await readFile(path, "utf-8"));
    // Other type codes are not computers.
    if (data.TypeCode !== 1) return undefined;

    const host: string | undefined = data.TcpHostName || undefined;
    return {
      id: data.UniqueId || path,
      deviceId: data.NeuronId || undefined,
      name: data.DisplayName || data.ConnectDisplayName || host || "Untitled",
      path,
      host,
      protocol: PROTOCOLS[data.ProtocolTypeCode],
      tags: Array.isArray(data.Tags) ? data.Tags.filter((tag: unknown) => typeof tag === "string") : [],
      lastConnected:
        data.LastConnectedTime > 0 ? new Date((data.LastConnectedTime + COCOA_EPOCH_SECONDS) * 1000) : undefined,
    };
  } catch (error) {
    // One unreadable file, e.g. half-written by a sync, should not hide the others.
    console.error(`Could not read ${path}`, error);
    return undefined;
  }
}
