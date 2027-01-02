import { Icon, type Image } from "@raycast/api";
import type { IconKey } from "../lib/model";

export const ICONS: Record<IconKey, Image.Source> = {
  verdict: Icon.CircleFilled,
  wifi: Icon.Wifi,
  signal: Icon.Signal3,
  router: Icon.Network,
  globe: Icon.Globe,
  dns: Icon.Hashtag,
  computer: Icon.Monitor,
  app: Icon.AppWindow,
  path: Icon.Ruler,
  lock: Icon.Lock,
  vpn: Icon.Lock,
  hotspot: Icon.Mobile,
  ethernet: Icon.Plug,
  login: Icon.Key,
};
