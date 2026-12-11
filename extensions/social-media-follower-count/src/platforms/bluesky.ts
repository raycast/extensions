import { fetchJson } from "./http";
import { Provider } from "./platform";

export const bluesky: Provider = {
  name: "Bluesky",
  metric: "Followers",

  hosts: ["bsky.app"],
  preference: "blueskyProfiles",
  example: "@name.bsky.social",

  urlForHandle(handle) {
    if (/^(?:did:[a-z]+:[\w.:-]+|[a-z\d-]+(?:\.[a-z\d-]+)+)$/i.test(handle)) {
      return `https://bsky.app/profile/${handle}`;
    }
  },

  parseProfile(url) {
    const actor = /^\/profile\/([\w.:-]+)\/?$/.exec(url.pathname)?.[1]?.toLowerCase();
    if (actor) {
      return { id: actor, label: `@${actor}`, url: `https://bsky.app/profile/${actor}` };
    }
  },

  async count(account) {
    const endpoint = new URL("https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile");
    endpoint.searchParams.set("actor", account.id);
    const profile = await fetchJson<{ followersCount?: number }>(endpoint);
    return profile.followersCount;
  },
};
