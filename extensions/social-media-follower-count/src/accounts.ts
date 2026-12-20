import { parseAccount, platforms, providers } from "./platforms";
import { Account, Platform } from "./platforms/platform";

export type ProfileInputs = Partial<Record<Platform, string>>;

export type InvalidProfile = {
  key: string;
  input: string;
  error: string;
};

export type ConfiguredProfile = Account | InvalidProfile;

export function isAccount(profile: ConfiguredProfile): profile is Account {
  return "platform" in profile;
}

function profileUrl(input: string, platform: Platform) {
  if (input.includes("://")) {
    return input;
  }

  if (input.includes("/")) {
    return `https://${input}`;
  }

  if (/[?#]/.test(input)) {
    return;
  }

  return providers[platform].urlForHandle(input.replace(/^@/, ""));
}

export function readProfiles(inputs: ProfileInputs): ConfiguredProfile[] {
  const profiles = new Map<string, ConfiguredProfile>();

  for (const platform of platforms) {
    const provider = providers[platform];
    const values = inputs[platform]?.trim().split(/[\s,]+/) ?? [];

    for (const input of values.filter(Boolean)) {
      const url = profileUrl(input, platform);
      const account = url ? parseAccount(url) : undefined;
      if (account?.platform === platform) {
        profiles.set(account.key, account);
      } else {
        const key = `invalid:${platform}:${input}`;
        const error = account
          ? `Move this profile to ${providers[account.platform].name} settings.`
          : `In ${provider.name} settings, use a profile link or a handle like ${provider.example}.`;
        profiles.set(key, { key, input, error });
      }
    }
  }

  return [...profiles.values()];
}
