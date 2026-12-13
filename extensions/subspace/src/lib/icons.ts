import { Icon, Image } from "@raycast/api";
import { HostIcon } from "./types";

// Raycast has no Mac model or OS logos, so these are close generic icons.
const HOST_ICONS: Record<HostIcon, Image.ImageLike> = {
  macbook: Icon.Monitor,
  macmini: Icon.ComputerChip,
  imac: Icon.Desktop,
  macstudio: Icon.ComputerChip,
  macpro: Icon.HardDrive,
  linux: Icon.Terminal,
  windows: Icon.AppWindowGrid2x2,
  other: Icon.Globe,
};

export function hostIcon(icon: HostIcon): Image.ImageLike {
  return HOST_ICONS[icon] ?? Icon.Desktop;
}
