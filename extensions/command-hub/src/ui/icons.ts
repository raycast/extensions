import { existsSync } from "node:fs";
import { Icon } from "@raycast/api";
import type { Image } from "@raycast/api";
import type {
  Catalog,
  DiscoveredApplication,
  DiscoveredRaycastCommand,
  DiscoveredScriptCommand,
} from "../domain/catalog";
import { findCommand } from "../domain/catalog";
import type { HubItem } from "../domain/types";

export interface IconOption {
  key: string;
  label: string;
  icon: Icon;
}

/** A deliberately small, stable icon vocabulary for sections and items. */
export const ICON_OPTIONS: readonly IconOption[] = [
  { key: "star", label: "Star", icon: Icon.Star },
  { key: "app", label: "Applications", icon: Icon.AppWindow },
  { key: "sparkles", label: "AI & Sparkles", icon: Icon.Stars },
  { key: "code", label: "Code", icon: Icon.Code },
  { key: "command", label: "Command", icon: Icon.CommandSymbol },
  { key: "terminal", label: "Terminal", icon: Icon.Terminal },
  { key: "chart", label: "Chart", icon: Icon.BarChart },
  { key: "document", label: "Document", icon: Icon.Document },
  { key: "globe", label: "Globe", icon: Icon.Globe },
  { key: "network", label: "Network", icon: Icon.Network },
  { key: "rocket", label: "Rocket", icon: Icon.Rocket },
  { key: "message", label: "Messages", icon: Icon.SpeechBubble },
  { key: "folder", label: "Folder", icon: Icon.Folder },
  { key: "link", label: "Link", icon: Icon.Link },
  { key: "play", label: "Play", icon: Icon.Play },
  { key: "bookmark", label: "Bookmark", icon: Icon.Bookmark },
  { key: "calendar", label: "Calendar", icon: Icon.Calendar },
  { key: "clock", label: "Clock", icon: Icon.Clock },
  { key: "cloud", label: "Cloud", icon: Icon.Cloud },
  { key: "wifi", label: "Wi-Fi", icon: Icon.Wifi },
  { key: "shield", label: "Shield", icon: Icon.Shield },
  { key: "hammer", label: "Tools", icon: Icon.Hammer },
  { key: "wrench", label: "Repair", icon: Icon.WrenchScrewdriver },
  { key: "brush", label: "Design", icon: Icon.Brush },
  { key: "camera", label: "Camera", icon: Icon.Camera },
  { key: "music", label: "Music", icon: Icon.Music },
  { key: "map", label: "Map", icon: Icon.Map },
  { key: "mail", label: "Mail", icon: Icon.Envelope },
  { key: "person", label: "Person", icon: Icon.Person },
  { key: "store", label: "Store", icon: Icon.Store },
  { key: "download", label: "Download", icon: Icon.Download },
  { key: "plug", label: "Plug-in", icon: Icon.Plug },
  { key: "key", label: "Key", icon: Icon.Key },
  { key: "cpu", label: "Computer", icon: Icon.ComputerChip },
  { key: "desktop", label: "Desktop", icon: Icon.Desktop },
  { key: "list", label: "List", icon: Icon.List },
  { key: "grid", label: "Grid", icon: Icon.AppWindowList },
  { key: "video", label: "Video", icon: Icon.Video },
  { key: "image", label: "Image", icon: Icon.Image },
  { key: "file", label: "File", icon: Icon.TextDocument },
];

const ICON_BY_KEY = new Map(ICON_OPTIONS.map((option) => [option.key, option.icon]));
const PATH_EXISTS_CACHE = new Map<string, boolean>();

export function pathExists(path: string): boolean {
  const cached = PATH_EXISTS_CACHE.get(path);
  if (cached !== undefined) return cached;
  const result = existsSync(path);
  PATH_EXISTS_CACHE.set(path, result);
  return result;
}

export function clearIconPathCache(): void {
  PATH_EXISTS_CACHE.clear();
}

export function sectionIcon(key: string): Image.ImageLike {
  return ICON_BY_KEY.get(key) ?? Icon.Folder;
}

function iconKeyValue(key: string): string {
  return `icon:${key}`;
}

export function iconPickerValue(key: string): string {
  return iconKeyValue(key);
}

export function itemIconValueFromKey(key: string): string {
  return key ? iconKeyValue(key) : "";
}

export function iconKeyFromItemValue(value: string): string {
  if (value.startsWith("icon:")) {
    const key = value.slice("icon:".length);
    return ICON_BY_KEY.has(key) ? key : "";
  }
  return "";
}

export function iconOptionLabel(value: string): string {
  if (!value) return "Automatic";
  if (value.startsWith("icon:")) {
    return ICON_OPTIONS.find((option) => iconKeyValue(option.key) === value)?.label ?? "Automatic";
  }
  if (value.startsWith("emoji:")) return `Emoji ${value.slice("emoji:".length)}`;
  if (value.startsWith("file:")) return "File icon";
  return "Automatic";
}

export function resolveItemIcon(item: HubItem, catalog: Catalog): Image.ImageLike {
  const custom = item.icon.trim();
  if (custom.startsWith("icon:")) {
    const key = custom.slice("icon:".length);
    const icon = ICON_BY_KEY.get(key);
    if (icon) return icon;
  }
  if (custom.startsWith("emoji:") && custom.length > "emoji:".length) {
    return custom.slice("emoji:".length);
  }
  if (custom.startsWith("file:")) {
    const path = custom.slice("file:".length);
    if (path && pathExists(path)) return { fileIcon: path };
  }
  if (/\p{Extended_Pictographic}/u.test(custom)) return custom;

  switch (item.type) {
    case "application": {
      if (pathExists(item.target.path)) return { fileIcon: item.target.path };
      return Icon.AppWindow;
    }
    case "raycast-command": {
      const { ownerOrAuthor, extensionName, commandName } = item.target;
      if (ownerOrAuthor && extensionName && commandName) {
        const command = findCommand(catalog, ownerOrAuthor, extensionName, commandName);
        if (command?.iconPath && pathExists(command.iconPath)) return { source: command.iconPath };
      }
      return Icon.CommandSymbol;
    }
    case "script-command":
      return Icon.Terminal;
    case "url":
      return Icon.Link;
    case "file": {
      if (pathExists(item.target.path)) return { fileIcon: item.target.path };
      return item.target.isDirectory ? Icon.Folder : Icon.TextDocument;
    }
  }
}

export function catalogEntryIcon(
  entry: DiscoveredApplication | DiscoveredRaycastCommand | DiscoveredScriptCommand,
): Image.ImageLike {
  if ("commandSlug" in entry) {
    const emoji = entry.icon?.trim();
    if (emoji && /\p{Extended_Pictographic}/u.test(emoji)) return emoji;
    return Icon.Terminal;
  }
  if ("extensionName" in entry) {
    if (entry.iconPath && pathExists(entry.iconPath)) return { source: entry.iconPath };
    return Icon.CommandSymbol;
  }
  if (pathExists(entry.path)) return { fileIcon: entry.path };
  return Icon.AppWindow;
}
