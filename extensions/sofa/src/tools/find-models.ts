import { findModels, parsePlatform } from "../sofa/query";
import { answer } from "./shared";

type Input = {
  /** Model name or part of it ("MacBook Air M2", "iPhone 16 Pro"), a model identifier ("Mac14,2", "iPhone17,1") or a Mac board ID ("J413AP"). */
  query: string;
  /** Limit the search to one platform: "macos", "ios", "tvos", "watchos" or "visionos". */
  platform?: string;
  /** Maximum number of models to return (1-25, default 8). */
  limit?: number;
};

/**
 * Looks up Apple devices and their OS compatibility: the major versions each model supports with the
 * latest version and the build for that model, the major versions it cannot run, and for Macs the
 * installer download links of its newest version.
 */
export default async function (input: Input) {
  return answer((dataset) => findModels(dataset, input.query, parsePlatform(input.platform), input.limit));
}
