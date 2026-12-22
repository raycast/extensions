import { Tool } from "@raycast/api";
import { addFetch } from "../lib/pulli-client";
import { classifySource } from "../lib/source-kind";
import { withToolGuard } from "../lib/tool-guard";

type Input = {
	/**
	 * Source to queue: an http(s) URL, a magnet: link, or an absolute .torrent file path.
	 */
	source: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
	const kind = classifySource(input.source.trim()) ?? "source";
	return {
		message: `Add this ${kind} to Pulli?`,
		info: [{ name: "Source", value: input.source.trim() }],
	};
};

/**
 * Queue a new fetch in Pulli. Accepts http(s) URLs, magnet links, and absolute .torrent paths.
 * Does not start the fetch — Pulli's scheduler picks it up from preferences.
 */
export default async function tool(input: Input) {
	const source = input.source.trim();
	const kind = classifySource(source);
	if (!kind) {
		throw new Error("Invalid source. Use an http(s) URL, magnet link, or absolute .torrent path.");
	}

	return withToolGuard(async () => {
		const { id } = await addFetch(source);
		return { id, kind, source };
	});
}
