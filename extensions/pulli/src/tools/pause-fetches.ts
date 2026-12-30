import type { Tool } from "@raycast/api";
import { eachFetch } from "../lib/each-fetch";
import { stopFetch } from "../lib/pulli-client";
import { withToolGuard } from "../lib/tool-guard";

type Input = {
	/**
	 * Fetch ids to pause. Get ids from list-fetches — never invent them.
	 */
	ids: string[];
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
	const count = input.ids.length;
	return {
		message: count === 1 ? "Pause this fetch?" : `Pause ${count} fetches?`,
		info: [{ name: "IDs", value: input.ids.join(", ") }],
	};
};

/**
 * Pause one or more active fetches.
 * Returns `paused`, the ids that were paused, and `failed`, each other id with why.
 */
export default async function tool(input: Input) {
	if (input.ids.length === 0) {
		throw new Error("Provide at least one fetch id from list-fetches.");
	}
	return withToolGuard(async () => {
		const { done, failed } = await eachFetch(input.ids, stopFetch);
		return { paused: done, failed };
	});
}
