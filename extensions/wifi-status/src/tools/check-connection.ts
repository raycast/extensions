import { connectionForAi } from "../lib/ai-check";
import { FULL_PLAN } from "../lib/collect";
import { buildMainModel } from "../lib/model";
import { collectOnce } from "../lib/raycast/context";

/**
 * Measures the connection now (about 10 seconds) and returns the diagnosis and every reading with its color
 * (green good, orange degraded, red bad, blue informational, gray not measured). No network name, access
 * point or public IP.
 */
export default async function tool() {
  // Through collectOnce: it loads the salt first, so a recent speed test on this network is recognised.
  const r = await collectOnce(null, { ...FULL_PLAN, scan: false });
  return connectionForAi(
    buildMainModel(r, [], () => ""),
    r,
  );
}
