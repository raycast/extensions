import { LocalStorage } from "@raycast/api";

/**
 * The channel the Channel Feed widget shows. It is stored here rather than in
 * the widget's preferences because Raycast cannot offer a list of channels
 * there; Search Channels is that list, and an extension's commands and widgets
 * share this storage.
 */
const FEED_CHANNEL_KEY = "buzz.widgets.feedChannel";

export async function getFeedChannel(): Promise<string | null> {
  return (await LocalStorage.getItem<string>(FEED_CHANNEL_KEY)) ?? null;
}

export async function setFeedChannel(channelId: string): Promise<void> {
  await LocalStorage.setItem(FEED_CHANNEL_KEY, channelId);
}
