import type { Tool } from "@raycast/api";
import { readLocalNetwork } from "../lib/local-network";
import { BUSY_FIX, VERDICTS } from "../lib/speed";
import { runSpeedTest } from "../lib/speed-line";

/** Asked first, since a test can use a lot of data. */
export const confirmation: Tool.Confirmation<undefined> = async () => ({
  message: "Test your internet speed? It takes about 20 seconds and uses up to 1.3 GB.",
});

export default async function tool() {
  const [result, local] = await Promise.all([runSpeedTest(), readLocalNetwork().catch(() => undefined)]);
  const grade = result.under_load_grade;
  return {
    ...result,
    finding: grade && (grade === "poor" ? BUSY_FIX : VERDICTS[grade]),
    // Null when this computer's network settings couldn't be read.
    through_vpn: local === undefined ? null : (local?.tunnel ?? false),
  };
}
