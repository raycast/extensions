import { Action, type Tool } from "@raycast/api";
import { eachFetch } from "../lib/each-fetch";
import { PulliError } from "../lib/pulli-error";
import { readFetch, startFetch } from "../lib/pulli-client";
import { withToolGuard } from "../lib/tool-guard";

type Input = {
	/**
	 * Fetch ids to resume. Get ids from list-fetches — never invent them.
	 */
	ids: string[];
	/**
	 * When true, discard partial progress and fetch again from zero.
	 */
	fromScratch?: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
	const count = input.ids.length;
	const mode = input.fromScratch ? "from scratch" : "resume";
	return {
		...(input.fromScratch && { style: Action.Style.Destructive }),
		message: count === 1 ? `${capitalize(mode)} this fetch?` : `${capitalize(mode)} ${count} fetches?`,
		info: [{ name: "IDs", value: input.ids.join(", ") }],
	};
};

/**
 * Resume one or more paused or failed fetches.
 * Pass fromScratch=true only when the user wants to discard partial progress.
 * A running fetch is not restarted from scratch: pause it first.
 * Returns `resumed`, the ids that were resumed, and `failed`, each other id with why.
 */
export default async function tool(input: Input) {
	if (input.ids.length === 0) {
		throw new Error("Provide at least one fetch id from list-fetches.");
	}
	const fromScratch = input.fromScratch === true;
	return withToolGuard(async () => {
		const { done, failed } = await eachFetch(input.ids, fromScratch ? restartFromScratch : startFetch);
		return { resumed: done, failed, fromScratch };
	});
}

/// Pulli answers a forced start of a running fetch as done without restarting
/// it, so a running one is refused here rather than reported as restarted. A
/// fetch waiting out a retry is the exception: Pulli cancels the wait and
/// starts over.
async function restartFromScratch(id: string): Promise<void> {
	const { lifecycle } = (await readFetch(id)).detail;
	const waitingToRetry = lifecycle.activity.kind === "waiting" && lifecycle.activity.reason === "retry";
	if (lifecycle.is_active && !waitingToRetry) {
		throw new PulliError("conflict", "It is running, so it was not restarted. Pause it first.");
	}
	await startFetch(id, { force: true });
}

function capitalize(value: string): string {
	return value.charAt(0).toUpperCase() + value.slice(1);
}
