import { LaunchProps, showToast, Toast } from "@raycast/api";
import { showErrorToast } from "./lib/error-toast";
import { addFetch } from "./lib/pulli-client";
import { classifySource, type SourceKind } from "./lib/source-kind";
import { wakePulli } from "./lib/wake";

// `no-view` command. Source is required (package.json argument).
// Accepts http(s), magnet:, and absolute .torrent paths — core's
// BitTorrent resolver owns the magnet/torrent ingest path.
// Does NOT start the fetch — Pulli's scheduler picks it up from prefs.
// Opens Pulli first when it isn't listening.

interface Arguments {
	source: string;
}

export default async function Command(props: LaunchProps<{ arguments: Arguments }>) {
	const source = props.arguments.source.trim();
	const kind = classifySource(source);
	if (!kind) {
		await showToast({
			style: Toast.Style.Failure,
			title: "Invalid source",
			message: "Use an http(s) URL, magnet link, or absolute .torrent path.",
		});
		return;
	}

	try {
		await wakePulli();
		await showToast({ style: Toast.Style.Animated, title: "Queueing in Pulli…" });
		const { filename } = await addFetch(source);
		await showToast({
			style: Toast.Style.Success,
			title: "Added to Pulli",
			message: successMessage(kind, filename),
		});
	} catch (error) {
		await showErrorToast(error);
	}
}

const KIND_LABEL: Record<SourceKind, string> = {
	http: "Fetch",
	magnet: "Magnet",
	torrent: "Torrent",
};

/// Pulli may still be resolving the name when it answers.
function successMessage(kind: SourceKind, filename: string): string {
	return filename ? `${KIND_LABEL[kind]} · ${filename}` : KIND_LABEL[kind];
}
