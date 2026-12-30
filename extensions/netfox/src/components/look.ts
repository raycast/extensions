import { Color, Icon, Image } from "@raycast/api";

const KIND: Record<string, { icon: Icon; title: string }> = {
  computer: { icon: Icon.Desktop, title: "Computer" },
  laptop: { icon: Icon.Monitor, title: "Laptop" },
  mobile: { icon: Icon.Mobile, title: "Phone" },
  tablet: { icon: Icon.Mobile, title: "Tablet" },
  tv: { icon: Icon.Video, title: "TV" },
  speaker: { icon: Icon.Speaker, title: "Speaker" },
  printer: { icon: Icon.Print, title: "Printer" },
  homekit: { icon: Icon.House, title: "Smart Home" },
  router: { icon: Icon.Wifi, title: "Router" },
  unknown: { icon: Icon.QuestionMarkCircle, title: "Unknown" },
};
/** A kind a newer Netfox names is shown in its own word. */
export const kindOf = (kind: string) => KIND[kind] ?? { icon: Icon.QuestionMarkCircle, title: kind };

/** A risk or a finding's severity. Null is a device never scanned, or a port no rule speaks of: grey, and never green. */
export function levelOf(level: string | null): { title: string; color: Color; icon: Image.ImageLike } {
  switch (level) {
    case "high":
      return { title: "High", color: Color.Red, icon: { source: Icon.Warning, tintColor: Color.Red } };
    case "medium":
      return { title: "Medium", color: Color.Orange, icon: { source: Icon.Warning, tintColor: Color.Orange } };
    case "low":
      return { title: "Low", color: Color.Green, icon: { source: Icon.Shield, tintColor: Color.Green } };
    default:
      return {
        title: level ?? "Not Scanned",
        color: Color.SecondaryText,
        icon: { source: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText },
      };
  }
}

/** Whether a device is online. From an old answer it only was, and nothing about it is green. */
export function statusOf(online: boolean, isOld: boolean): { title: string; color: Color } {
  if (!online) return { title: "Offline", color: Color.SecondaryText };
  return isOld ? { title: "Online Then", color: Color.SecondaryText } : { title: "Online", color: Color.Green };
}

/** The open ports, or the word for having none: never scanned is not the same as none open. */
export const portsOf = (ports: number[] | null): (number | string)[] =>
  ports === null ? ["Not scanned"] : ports.length === 0 ? ["None open"] : ports;
