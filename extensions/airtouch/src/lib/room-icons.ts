import { LocalStorage } from "@raycast/api";
import type { ZoneState } from "@oscartbeaumont/airtouch";
import { getConfigKey } from "./config";

export type RoomIconOverrides = Record<string, string>;

/**
 * Curated, low-risk room icon pool. Deliberately excludes flags, people,
 * hand gestures and other emojis that could be read as offensive.
 */
export const DEFAULT_ROOM_ICONS = [
  "🛋️",
  "🍳",
  "💻",
  "🛏️",
  "🛁",
  "🧺",
  "🚪",
  "🪟",
  "🌿",
  "🕯️",
  "📚",
  "🎮",
  "🧸",
  "🪴",
  "🎨",
  "🍽️",
  "🪑",
  "🧹",
  "🛠️",
  "🎧",
  "📺",
  "🪞",
  "🧴",
  "🛒",
  "🪥",
  "🧻",
  "🪣",
  "🧳",
] as const;

const FALLBACK_ICON = "🏠";

function storageKey(): string {
  return `airtouch.roomIcons.${getConfigKey()}`;
}

function cleanOverrides(overrides: RoomIconOverrides): RoomIconOverrides {
  const cleaned: RoomIconOverrides = {};
  for (const [zoneId, value] of Object.entries(overrides)) {
    const trimmed = value.trim();
    if (trimmed.length > 0) cleaned[zoneId] = trimmed;
  }
  return cleaned;
}

export async function getRoomIconOverrides(): Promise<RoomIconOverrides> {
  const raw = await LocalStorage.getItem<string>(storageKey());
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const overrides: RoomIconOverrides = {};
    for (const [zoneId, value] of Object.entries(parsed)) {
      if (typeof value === "string") overrides[zoneId] = value.trim();
    }
    return cleanOverrides(overrides);
  } catch {
    return {};
  }
}

export async function setRoomIconOverrides(
  overrides: RoomIconOverrides,
): Promise<void> {
  const cleaned = cleanOverrides(overrides);
  if (Object.keys(cleaned).length === 0) {
    await LocalStorage.removeItem(storageKey());
    return;
  }
  await LocalStorage.setItem(storageKey(), JSON.stringify(cleaned));
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Stable pseudo-random default icon for each room, unique where possible. */
export function defaultRoomIcons(zones: ZoneState[]): Map<number, string> {
  const icons = new Map<number, string>();
  const used = new Set<string>();
  const configKey = getConfigKey();

  for (const zone of zones) {
    const start =
      hashString(`${configKey}:${zone.id}:${zone.name}`) %
      DEFAULT_ROOM_ICONS.length;
    let icon: string = DEFAULT_ROOM_ICONS[start]!;
    for (let offset = 0; offset < DEFAULT_ROOM_ICONS.length; offset++) {
      const candidate =
        DEFAULT_ROOM_ICONS[(start + offset) % DEFAULT_ROOM_ICONS.length]!;
      if (!used.has(candidate)) {
        icon = candidate;
        break;
      }
    }
    used.add(icon);
    icons.set(zone.id, icon);
  }
  return icons;
}

export function resolveRoomIcons(
  zones: ZoneState[],
  overrides: RoomIconOverrides,
): Map<number, string> {
  const defaults = defaultRoomIcons(zones);
  const icons = new Map<number, string>();
  for (const zone of zones) {
    const override = overrides[String(zone.id)]?.trim();
    icons.set(
      zone.id,
      override && override.length > 0
        ? override
        : (defaults.get(zone.id) ?? FALLBACK_ICON),
    );
  }
  return icons;
}

export function defaultRoomIcon(zones: ZoneState[], zoneId: number): string {
  return defaultRoomIcons(zones).get(zoneId) ?? FALLBACK_ICON;
}
