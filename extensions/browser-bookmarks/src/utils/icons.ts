import { Color, Icon, Image } from "@raycast/api";
import { getFavicon } from "@raycast/utils";

import { isPrivateHostname } from "./network";

export function getBookmarkIcon(url: string, favicon?: string, service?: string) {
  if (favicon) {
    return {
      source: favicon,
      fallback: Icon.Globe,
      mask: Image.Mask.RoundedRectangle,
    };
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      if (isPrivateHostname(parsed.hostname)) {
        return { source: Icon.Network, tintColor: Color.SecondaryText };
      }

      if (parsed.username || parsed.password) return Icon.Globe;
      if (service) {
        const endpoint = new URL(service);
        if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password)
          return Icon.Globe;
        endpoint.searchParams.set("url", url);
        endpoint.searchParams.set("size", "32..64..128");
        return { source: endpoint.href, fallback: Icon.Globe, mask: Image.Mask.RoundedRectangle };
      }

      return getFavicon(url, { fallback: Icon.Globe, mask: Image.Mask.RoundedRectangle });
    }
  } catch {
    // Invalid URL (e.g. about:, javascript:, data:)
  }
  return Icon.Globe;
}
