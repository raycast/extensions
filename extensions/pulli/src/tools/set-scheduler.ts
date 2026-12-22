import { Tool } from "@raycast/api";
import { setSchedulerMode } from "../lib/pulli-client";
import { withToolGuard } from "../lib/tool-guard";

type Input = {
	/**
	 * Force the scheduler gate. "active" lets fetches run; "sleep" pauses them.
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
 * Force Pulli's fetch scheduler active or asleep.
 */
export default async function tool(input: Input) {
	return withToolGuard(async () => {
		await setSchedulerMode(input.mode);
		return { mode: input.mode };
	});
}
