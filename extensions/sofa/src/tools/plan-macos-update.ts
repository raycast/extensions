import { updatePlan } from "../sofa/query";
import { answer } from "./shared";

type Input = {
  /** The macOS version to install, e.g. "27.3". Leave empty for the newest release. */
  version?: string;
  /** A specific build, e.g. "26C62". Leave empty for the build most Macs need. */
  build?: string;
  /** "update" when the Macs are on the same major version (default), "upgrade" when they are on the previous one. */
  startFrom?: string;
  /** The deferral of the managed Macs in days (1-90), to get the date they are offered the release. */
  deferralDays?: number;
  /** Deadline in device local time for the DDM enforcement declaration, as "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM". */
  deadline?: string;
};

/**
 * Plans the rollout of a macOS update: the product keys (MSU_UPDATE_…) for AutoInstallProductKeys, the
 * command that queues the update to install tonight, the DDM declarations for enforcement and for deferral
 * and downloads, the dates on which deferred devices are offered the release, and how long it stays
 * installable. Changes nothing; it returns text for an MDM or a script.
 */
export default async function (input: Input) {
  return answer((dataset) => updatePlan(dataset, input));
}
