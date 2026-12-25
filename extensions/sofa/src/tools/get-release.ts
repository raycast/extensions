import { parsePlatform, releaseDetails } from "../sofa/query";
import { answer } from "./shared";

type Input = {
  /** "macos", "ios" (also covers iPadOS), "safari", "tvos", "watchos" or "visionos". */
  platform: string;
  /** The full version number, e.g. "27.2.1" or "15.7.3". */
  version: string;
};

/**
 * Full details of one release: builds, dates, SOFA's summary and recommendation, the IDs of all CVEs it
 * fixes, the actively exploited ones, the security notes link and, for macOS, installer download links.
 */
export default async function (input: Input) {
  return answer((dataset) => {
    const platform = parsePlatform(input.platform);
    if (!platform) throw new Error("A platform is required.");
    return releaseDetails(dataset, platform, input.version);
  });
}
