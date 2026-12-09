import { getPreferenceValues } from "@raycast/api";

export const APP_STORE_URL =
  "https://apps.apple.com/app/itsyhome/id6758070650?pt=128408623&ct=raycast-itsyhome";
export const WEBSITE_URL = "https://itsyhome.app/?utm_source=raycast-itsyhome";

type Preferences = {
  host?: string;
  port?: string;
};

export type ListDevice = {
  name: string;
  type: string;
  icon?: string;
  room?: string;
  reachable: boolean;
};

export type DeviceInfo = ListDevice & {
  state?: Record<string, unknown>;
};

export type SceneInfo = {
  name: string;
  icon?: string;
  state?: {
    on?: boolean;
  };
};

export type GroupInfo = {
  name: string;
  icon: string;
  devices: number;
  room?: string;
};

export type ActionResponse = {
  status: "success" | "partial" | "error";
  message?: string;
};

function baseUrl(): string {
  const prefs = getPreferenceValues<Preferences>();
  const host = (prefs.host || "127.0.0.1").trim();
  const port = (prefs.port || "8423").trim();
  return `http://${host}:${port}`;
}

export function encodeTarget(target: string): string {
  return target
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(`${baseUrl()}${path}`);
  if (!response.ok) {
    const body = await response.text();
    let detail = body;
    try {
      const parsed = JSON.parse(body) as { message?: string };
      if (parsed.message) {
        detail = parsed.message;
      }
    } catch {
      // keep raw body text
    }
    throw new Error(detail || `Itsyhome returned HTTP ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export function isProRequiredError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return message.toLowerCase().includes("pro required");
}

export function isSensorType(type: string): boolean {
  return type.endsWith("-sensor");
}

export function deviceTarget(
  device: Pick<ListDevice, "name" | "room">,
): string {
  return device.room ? `${device.room}/${device.name}` : device.name;
}

export function groupTarget(group: Pick<GroupInfo, "name" | "room">): string {
  return group.room
    ? `${group.room}/group.${group.name}`
    : `group.${group.name}`;
}

export function formatDeviceState(info: DeviceInfo): string {
  if (!info.reachable) {
    return "Offline";
  }
  const state = info.state;
  if (!state || Object.keys(state).length === 0) {
    return "Reachable";
  }

  const parts: string[] = [];
  if (typeof state.on === "boolean") {
    parts.push(state.on ? "On" : "Off");
  }
  if (typeof state.brightness === "number") {
    parts.push(`${state.brightness}%`);
  }
  if (typeof state.position === "number") {
    parts.push(`${state.position}% open`);
  }
  if (typeof state.temperature === "number") {
    parts.push(`${state.temperature}°C`);
  }
  if (typeof state.targetTemperature === "number") {
    parts.push(`Target ${state.targetTemperature}°C`);
  }
  if (typeof state.humidity === "number") {
    parts.push(`${state.humidity}% humidity`);
  }
  if (typeof state.locked === "boolean") {
    parts.push(state.locked ? "Locked" : "Unlocked");
  }
  if (typeof state.open === "boolean") {
    parts.push(state.open ? "Open" : "Closed");
  }
  if (typeof state.detected === "boolean") {
    if (info.type === "contact-sensor") {
      parts.push(state.detected ? "Open" : "Closed");
    } else if (info.type === "motion-sensor") {
      parts.push(state.detected ? "Motion detected" : "No motion");
    } else if (info.type === "occupancy-sensor") {
      parts.push(state.detected ? "Occupied" : "Clear");
    } else if (info.type === "smoke-sensor") {
      parts.push(state.detected ? "Smoke detected" : "Clear");
    } else if (info.type === "leak-sensor") {
      parts.push(state.detected ? "Leak detected" : "Dry");
    } else {
      parts.push(state.detected ? "Detected" : "Clear");
    }
  }
  if (typeof state.state === "string") {
    parts.push(state.state);
  }
  if (typeof state.mode === "string") {
    parts.push(state.mode);
  }

  if (parts.length > 0) {
    return parts.join(" · ");
  }

  return Object.entries(state)
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(" · ");
}

export function listDevices(): Promise<ListDevice[]> {
  return apiGet<ListDevice[]>("/list/devices");
}

export function getDeviceInfo(target: string): Promise<DeviceInfo> {
  return apiGet<DeviceInfo>(`/info/${encodeTarget(target)}`);
}

export function listScenes(): Promise<SceneInfo[]> {
  return apiGet<SceneInfo[]>("/list/scenes");
}

export function listGroups(): Promise<GroupInfo[]> {
  return apiGet<GroupInfo[]>("/list/groups");
}

export function toggleTarget(target: string): Promise<ActionResponse> {
  return apiGet<ActionResponse>(`/toggle/${encodeTarget(target)}`);
}

export function turnOnTarget(target: string): Promise<ActionResponse> {
  return apiGet<ActionResponse>(`/on/${encodeTarget(target)}`);
}

export function turnOffTarget(target: string): Promise<ActionResponse> {
  return apiGet<ActionResponse>(`/off/${encodeTarget(target)}`);
}

export function lockTarget(target: string): Promise<ActionResponse> {
  return apiGet<ActionResponse>(`/lock/${encodeTarget(target)}`);
}

export function unlockTarget(target: string): Promise<ActionResponse> {
  return apiGet<ActionResponse>(`/unlock/${encodeTarget(target)}`);
}

export function openTarget(target: string): Promise<ActionResponse> {
  return apiGet<ActionResponse>(`/open/${encodeTarget(target)}`);
}

export function closeTarget(target: string): Promise<ActionResponse> {
  return apiGet<ActionResponse>(`/close/${encodeTarget(target)}`);
}

export function setBrightness(
  target: string,
  level: number,
): Promise<ActionResponse> {
  return apiGet<ActionResponse>(`/brightness/${level}/${encodeTarget(target)}`);
}

export function setPosition(
  target: string,
  position: number,
): Promise<ActionResponse> {
  return apiGet<ActionResponse>(
    `/position/${position}/${encodeTarget(target)}`,
  );
}

export function executeScene(name: string): Promise<ActionResponse> {
  return apiGet<ActionResponse>(`/scene/${encodeURIComponent(name)}`);
}

export function deactivateScene(name: string): Promise<ActionResponse> {
  return apiGet<ActionResponse>(`/off/scene/${encodeURIComponent(name)}`);
}
