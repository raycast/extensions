import { macInstallers } from "../sofa/query";
import { answer } from "./shared";

type Input = {
  /** macOS version, e.g. "27.2.1", or a major version such as "26" for all of its installers. Leave empty for the newest macOS release. */
  version?: string;
};

/**
 * Download links from Apple's CDN for macOS installers: InstallAssistant.pkg (the full installer app) and,
 * for the newest release, the IPSW restore image for Apple silicon Macs.
 */
export default async function (input: Input) {
  return answer((dataset) => macInstallers(dataset, input.version));
}
