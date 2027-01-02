import type { HubItem, HubSection } from "./types";
import { TYPE_LABELS } from "./types";
import { uniqueCaseInsensitive } from "../utils/strings";

/** Everything Raycast's native search should index for an item. */
export function buildSearchKeywords(item: HubItem, section?: HubSection): string[] {
  const keywords: string[] = [TYPE_LABELS[item.type], item.description, ...item.keywords, ...item.aliases];

  if (section) {
    keywords.push(section.title, ...section.aliases);
  }

  switch (item.type) {
    case "application": {
      if (item.target.bundleId) keywords.push(item.target.bundleId);
      break;
    }
    case "raycast-command": {
      keywords.push(
        item.target.extensionTitle ?? "",
        item.target.commandTitle ?? "",
        item.target.extensionName ?? "",
        item.target.commandName ?? "",
      );
      break;
    }
    case "script-command": {
      keywords.push(item.target.packageName ?? "", item.target.commandSlug);
      break;
    }
    case "url": {
      try {
        const url = new URL(item.target.url);
        keywords.push(url.hostname);
      } catch {
        // The schema validates URLs before they reach the UI.
      }
      break;
    }
    case "file": {
      const parts = item.target.path.split("/").filter(Boolean);
      keywords.push(parts.at(-1) ?? "");
      break;
    }
  }

  return uniqueCaseInsensitive(keywords.map((keyword) => keyword.trim()).filter(Boolean));
}
