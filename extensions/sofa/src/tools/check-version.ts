import { parsePlatform, versionStatus } from "../sofa/query";
import { answer } from "./shared";

type Input = {
  /** "macos", "ios" (also covers iPadOS), "safari", "tvos", "watchos" or "visionos". */
  platform: string;
  /** The installed version to check, e.g. "26.5" or "15.7.1". */
  version: string;
};

/**
 * Checks whether an installed OS version is up to date. Returns the latest release of the same major
 * version, the newest major version, the updates released since, and how many CVEs (and which actively
 * exploited ones) those updates fix, i.e. what a device on that version is missing. A version newer than
 * the feed's releases of its major version comes back as not known: it cannot be confirmed as up to date.
 */
export default async function (input: Input) {
  return answer((dataset) => {
    const platform = parsePlatform(input.platform);
    if (!platform) throw new Error("A platform is required.");
    return versionStatus(dataset, platform, input.version);
  });
}
