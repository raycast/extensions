import { fetchJson } from "./http";
import { Provider } from "./platform";

export const mastodon: Provider = {
  name: "Mastodon",
  metric: "Followers",

  hosts: [],
  preference: "mastodonProfiles",
  example: "@name@server.social",

  urlForHandle(handle) {
    const match = /^([a-z\d_]+)@([a-z\d.-]+)$/i.exec(handle);
    if (match) {
      return `https://${match[2]}/@${match[1]}`;
    }
  },

  parseProfile(url) {
    const user = /^\/@([a-z\d_]+)\/?$/i.exec(url.pathname)?.[1]?.toLowerCase();
    const host = url.hostname;
    if (user && /^(?:[a-z\d-]+\.)+[a-z][a-z\d-]*$/i.test(host)) {
      return {
        id: `${user}@${host}`,
        label: `@${user}@${host}`,
        url: `https://${host}/@${user}`,
      };
    }
  },

  async count(account) {
    const endpoint = new URL("/api/v1/accounts/lookup", account.url);
    endpoint.searchParams.set("acct", account.id.split("@")[0]);
    const profile = await fetchJson<{ followers_count?: number }>(endpoint);
    return profile.followers_count;
  },
};
