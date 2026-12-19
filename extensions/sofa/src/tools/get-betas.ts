import { betaList, parsePlatform } from "../sofa/query";
import { answer } from "./shared";

type Input = {
  /** Limit the answer to one platform: "macos", "ios" (also covers iPadOS), "tvos", "watchos" or "visionos". Leave empty for all. */
  platform?: string;
};

/**
 * The current Apple developer betas: version, build and release date per platform. Betas are not security
 * releases, so they have no CVE data.
 */
export default async function (input: Input) {
  return answer((dataset) => betaList(dataset, parsePlatform(input.platform)));
}
