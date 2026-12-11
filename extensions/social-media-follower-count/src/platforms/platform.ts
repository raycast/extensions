export type Platform = "bluesky" | "mastodon" | "github" | "youtube";

type Profile = {
  id: string;
  label: string;
  url: string;
};

export type Account = Profile & { key: string; platform: Platform };

export type Credentials = {
  youtubeApiKey?: string;
};

type ProfilePreference = `${Platform}Profiles`;

export type Provider = {
  name: string;
  metric: "Followers" | "Subscribers";
  hosts: string[];
  preference: ProfilePreference;
  example: string;
  urlForHandle: (handle: string) => string | undefined;
  parseProfile: (url: URL) => Profile | undefined;
  count: (account: Account, credentials: Credentials) => Promise<number | undefined>;
};

export class CountError extends Error {}
