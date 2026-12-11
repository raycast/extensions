import { getAvatarIcon } from "@raycast/utils";

export function getAvatarForBuddy(name: string, twitterHandle?: string) {
  return twitterHandle
    ? `https://unavatar.io/twitter/${twitterHandle}?fallback=https://source.boringavatars.com/beam/${twitterHandle}`
    : getAvatarIcon(name);
}
