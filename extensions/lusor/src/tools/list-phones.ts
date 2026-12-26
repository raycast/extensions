import type { ListedDevice, LusorClient } from "@lusor/sdk";
import { createClient, redactText, requestError, workspaceKey } from "../lusor";

export type ToolPhone = {
  id: string;
  name: string;
  platform: string;
  status: "online" | "paused" | "offline" | "booting";
  online: boolean;
  connected: boolean;
  paused: boolean;
};

export type ListPhonesResult = {
  total: number;
  onlineCount: number;
  phones: ToolPhone[];
};

function mapDevice(device: ListedDevice, secret: string): ToolPhone {
  const connected = Boolean(device.connected);
  const paused = Boolean(device.paused);
  const booting = connected && !paused && device.timedPowerState === "booting";
  const online = connected && !paused && !booting;
  const status: ToolPhone["status"] = !connected ? "offline" : paused ? "paused" : booting ? "booting" : "online";
  return {
    id: device.id,
    name: redactText(device.name?.trim() || device.platform || "Phone", secret),
    platform: redactText(device.platform?.trim() || "unknown", secret),
    status,
    online,
    connected,
    paused,
  };
}

export async function listPhonesWithClient(
  client: Pick<LusorClient, "devices">,
  secret = workspaceKey(),
): Promise<ListPhonesResult> {
  try {
    const devices = await client.devices.list({});
    const phones = devices.filter((device) => device.id.trim().length > 0).map((device) => mapDevice(device, secret));
    return {
      total: phones.length,
      onlineCount: phones.filter((phone) => phone.online).length,
      phones,
    };
  } catch (error) {
    throw new Error(redactText(requestError(error, "Couldn't load phones from Lusor."), secret));
  }
}

/**
 * List phones in the configured Lusor workspace with their IDs, names, platforms, and online status.
 */
export default async function listPhones(): Promise<ListPhonesResult> {
  const client = createClient();
  if (!client) {
    throw new Error("Add your Lusor Workspace API Key in Raycast extension preferences.");
  }
  return listPhonesWithClient(client, workspaceKey());
}
