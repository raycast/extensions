import type { Tool } from "@raycast/api";
import { setSchedulerMode } from "../lib/pulli-client";
import { withToolGuard } from "../lib/tool-guard";

type Input = {
	/**
	 * Force the scheduler gate. "active" lets scheduled fetches run; "sleep" holds them.
	 * Fetches the user started keep running through "sleep".
	 * Session-scoped — the next work-window boundary can still demote the override.
	 */
	mode: "active" | "sleep";
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
	return {
		message: input.mode === "active" ? "Force the scheduler active?" : "Force the scheduler to sleep?",
		info: [{ name: "Mode", value: input.mode }],
	};
};

/**
 * Force Pulli's fetch scheduler active or asleep. This gates scheduled fetches only.
 * To stop fetches that are running, use pause-fetches.
 */
export default async function tool(input: Input) {
	return withToolGuard(async () => {
		await setSchedulerMode(input.mode);
		return { mode: input.mode };
	});
}
