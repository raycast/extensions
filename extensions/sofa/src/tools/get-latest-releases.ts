import { latestReleases, parsePlatform } from "../sofa/query";
import { answer } from "./shared";

type Input = {
  /** Limit the answer to one platform: "macos", "ios" (also covers iPadOS), "safari", "tvos", "watchos" or "visionos". Leave empty for all platforms. */
  platform?: string;
};

/**
 * The latest release of every major version Apple still updates, e.g. the current macOS 27, 26 and 15.
 * Each entry has version, build, release date, days since release, update priority, number of fixed CVEs,
 * the actively exploited ones and the link to Apple's security notes.
 */
export default async function (input: Input) {
  return answer((dataset) => ({ releases: latestReleases(dataset, parsePlatform(input.platform)) }));
}
