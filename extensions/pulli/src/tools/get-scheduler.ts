import { schedulerStatus } from "../lib/pulli-client";
import { withToolGuard } from "../lib/tool-guard";

/**
 * Read Pulli's fetch scheduler gate.
 * `status` is sleep, force_sleep, active or force_active, and `may_run_now` says whether scheduled fetches can run.
 * Fetches the user started run either way.
 * Also returns the work-window description and the next open and close times.
 */
export default async function tool() {
	return withToolGuard(schedulerStatus);
}
