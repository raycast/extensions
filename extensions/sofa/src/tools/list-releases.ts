import { findReleases, parsePlatform } from "../sofa/query";
import { answer } from "./shared";

type Input = {
  /** "macos", "ios" (also covers iPadOS), "safari", "tvos", "watchos" or "visionos". Leave empty for all platforms. */
  platform?: string;
  /** Only releases of one major version, e.g. "26" for macOS Tahoe 26 or "18" for iOS 18. */
  majorVersion?: string;
  /** Only releases on or after this date, as YYYY-MM-DD. */
  since?: string;
  /** Only releases that fix at least one actively exploited CVE. */
  onlyWithExploitedCves?: boolean;
  /** Maximum number of releases to return (1-60, default 20). */
  limit?: number;
};

/**
 * The release history, newest first: every release SOFA tracks with version, build, date, priority and
 * CVE counts. Use the filters for questions like "what did Apple release this month?" or "all macOS 26
 * updates".
 */
export default async function (input: Input) {
  return answer((dataset) =>
    findReleases(dataset, {
      platform: parsePlatform(input.platform),
      majorVersion: input.majorVersion,
      since: input.since,
      onlyWithExploitedCves: input.onlyWithExploitedCves,
      limit: input.limit,
    }),
  );
}
