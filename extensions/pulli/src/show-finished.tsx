import { Icon } from "@raycast/api";
import { FetchListScreen } from "./lib/fetch-list-screen";
import type { DetailedFetch } from "./lib/types";

// Top-level finished list — same polling + row actions as Show Fetches,
// filtered to the Finished placement and sorted newest-completed first.

export default function ShowFinished() {
	return (
		<FetchListScreen
			purpose="finished"
			searchPlaceholder="Search finished fetches…"
			empty={{
				icon: Icon.CheckCircle,
				title: "Nothing fetched yet",
				description: "Fetched files land here.",
			}}
			select={selectFinished}
		/>
	);
}

function selectFinished(items: DetailedFetch[]): DetailedFetch[] {
	return items
		.filter((item) => item.detail.lane === "finished")
		.sort((left, right) => finishedAt(right) - finishedAt(left));
}

/// Compared as instants: Pulli writes fractional seconds only when there are some.
function finishedAt(item: DetailedFetch): number {
	return Date.parse(item.detail.completed_at ?? item.updated_at);
}
