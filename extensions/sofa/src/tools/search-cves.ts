import { findCves, parsePlatform } from "../sofa/query";
import { answer } from "./shared";

type Input = {
  /** Words to look for in the CVE ID, component (e.g. "WebKit", "Kernel"), impact, description or fixing release (e.g. "27.2.1"). Leave empty to list by the filters only. */
  text?: string;
  /** Only CVEs fixed in a release of this platform: "macos", "ios", "safari", "tvos", "watchos" or "visionos". */
  platform?: string;
  /** Only CVEs that are known to be actively exploited. */
  onlyActivelyExploited?: boolean;
  /** Only CVEs listed in the CISA Known Exploited Vulnerabilities catalog. */
  onlyInCisaKev?: boolean;
  /** Maximum number of CVEs to return (1-50, default 20). */
  limit?: number;
};

/**
 * Searches the CVEs fixed in Apple releases, most recently fixed first. Each result has the exploitation
 * status, component, impact and the releases that fix it. `total` is the number of matches before the
 * limit. SOFA has component, impact and description only for part of the CVEs (rarely for actively
 * exploited ones), so a text search for a component can miss CVEs; search without text to see all.
 */
export default async function (input: Input) {
  return answer((dataset) =>
    findCves(dataset, {
      text: input.text,
      platform: parsePlatform(input.platform),
      onlyActivelyExploited: input.onlyActivelyExploited,
      onlyInCisaKev: input.onlyInCisaKev,
      limit: input.limit,
    }),
  );
}
