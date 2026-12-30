import { bluesky } from "./bluesky";
import { github } from "./github";
import { mastodon } from "./mastodon";
import { Account, Platform, Provider } from "./platform";
import { youtube } from "./youtube";

export const providers = { bluesky, mastodon, github, youtube } satisfies Record<Platform, Provider>;
export const platforms = Object.keys(providers) as Platform[];

const platformByHost = new Map(
  platforms.flatMap((platform) => providers[platform].hosts.map((host) => [host, platform] as const)),
);

export function parseAccount(input: string): Account | undefined {
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password || url.port) {
      return;
    }

    const platform = platformByHost.get(url.hostname) ?? "mastodon";
    const profile = providers[platform].parseProfile(url);
    return profile && { key: `${platform}:${profile.id}`, platform, ...profile };
  } catch {
    return undefined;
  }
}
