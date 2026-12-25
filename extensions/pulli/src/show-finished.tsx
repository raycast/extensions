import { Icon } from "@raycast/api";
import { FetchListScreen } from "./lib/fetch-list-screen";
import { selectFinishedFetches } from "./lib/fetch-projection";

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
			select={selectFinishedFetches}
		/>
	);
}
