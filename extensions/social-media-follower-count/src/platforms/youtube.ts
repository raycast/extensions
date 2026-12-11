import { fetchJson } from "./http";
import { CountError, Provider } from "./platform";

const channelIdPattern = /^UC[a-z\d_-]{22}$/i;

export const youtube: Provider = {
  name: "YouTube",
  metric: "Subscribers",

  hosts: ["youtube.com", "www.youtube.com"],
  preference: "youtubeProfiles",
  example: "@raycastapp",

  urlForHandle(handle) {
    return channelIdPattern.test(handle)
      ? `https://www.youtube.com/channel/${handle}`
      : `https://www.youtube.com/@${handle}`;
  },

  parseProfile(url) {
    const path = decodeURIComponent(url.pathname);
    const handle = /^\/(@[\p{L}\p{M}\p{N}_.·-]+)\/?$/u.exec(path)?.[1]?.toLowerCase();
    const channelId = /^\/channel\/(UC[a-z\d_-]{22})\/?$/i.exec(path)?.[1];
    if (handle) {
      return {
        id: handle,
        label: handle,
        url: `https://www.youtube.com/@${encodeURIComponent(handle.slice(1))}`,
      };
    }

    if (channelId) {
      return {
        id: channelId,
        label: channelId,
        url: `https://www.youtube.com/channel/${channelId}`,
      };
    }
  },

  async count(account, credentials) {
    const key = credentials.youtubeApiKey?.trim();
    if (!key) {
      throw new CountError("Add a YouTube API key in extension preferences");
    }

    const endpoint = new URL("https://www.googleapis.com/youtube/v3/channels");
    endpoint.searchParams.set("part", "statistics");
    endpoint.searchParams.set(account.id.startsWith("@") ? "forHandle" : "id", account.id);
    const result = await fetchJson<{ items?: { statistics?: { subscriberCount?: string } }[] }>(endpoint, {
      "X-Goog-Api-Key": key,
    });
    const channel = result.items?.[0];
    if (!channel) {
      throw new CountError("Channel not found");
    }

    const count = channel.statistics?.subscriberCount;
    return count && /^\d+$/.test(count) ? Number(count) : undefined;
  },
};
