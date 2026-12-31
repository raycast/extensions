import { fetchJson } from "./http";
import { Provider } from "./platform";

export const github: Provider = {
  name: "GitHub",
  metric: "Followers",

  hosts: ["github.com"],
  preference: "githubProfiles",
  example: "raycast",

  urlForHandle(handle) {
    return `https://github.com/${handle}`;
  },

  parseProfile(url) {
    const user = /^\/([a-z\d-]+)\/?$/i.exec(url.pathname)?.[1]?.toLowerCase();
    if (user) {
      return { id: user, label: `@${user}`, url: `https://github.com/${user}` };
    }
  },

  async count(account) {
    const profile = await fetchJson<{ followers?: number }>(new URL(`https://api.github.com/users/${account.id}`), {
      Accept: "application/vnd.github+json",
      "User-Agent": "Raycast-Social-Media-Follower-Count",
    });
    return profile.followers;
  },
};
