import { PlatformId } from "./types";

export interface Platform {
  id: PlatformId;
  /** Name used in lists and as prefix for bare version numbers */
  name: string;
  feed: string;
}

/** Order used everywhere a list shows several platforms. */
export const PLATFORMS: Platform[] = [
  { id: "macos", name: "macOS", feed: "macos_data_feed.json" },
  { id: "ios", name: "iOS & iPadOS", feed: "ios_data_feed.json" },
  { id: "safari", name: "Safari", feed: "safari_data_feed.json" },
  { id: "tvos", name: "tvOS", feed: "tvos_data_feed.json" },
  { id: "watchos", name: "watchOS", feed: "watchos_data_feed.json" },
  { id: "visionos", name: "visionOS", feed: "visionos_data_feed.json" },
];

export const PLATFORM_IDS = PLATFORMS.map((platform) => platform.id);

export function platformName(id: PlatformId): string {
  return PLATFORMS.find((platform) => platform.id === id)?.name ?? id;
}
