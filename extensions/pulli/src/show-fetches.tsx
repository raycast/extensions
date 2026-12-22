import { Icon, List } from "@raycast/api";
import { useState } from "react";
import { AddFromClipboardAction } from "./lib/add-from-clipboard-action";
import { FetchListScreen } from "./lib/fetch-list-screen";
import { groupByFetchLane, isFetchListActive } from "./lib/fetch-projection";
import type { DetailedFetch } from "./lib/types";

// Live list view for fetches.

type ShowListFilter = "all" | "active";

export default function ShowFetchList() {
	const [filter, setFilter] = useState<ShowListFilter>("all");
	const activeOnly = filter === "active";

	return (
		<FetchListScreen
			purpose="list"
			searchPlaceholder="Search fetches…"
			empty={
				activeOnly
					? {
							icon: Icon.Tray,
							title: "Nothing active",
							description: "Nothing is fetching right now.",
						}
					: {
							icon: Icon.Tray,
							title: "Nothing here yet",
							description: "Copy a URL or magnet link, then press Enter to add it.",
							action: <AddFromClipboardAction />,
						}
			}
			select={activeOnly ? selectActiveFetchList : undefined}
			sections={groupByFetchLane}
			searchBarAccessory={
				<List.Dropdown
					tooltip="Filter"
					value={filter}
					onChange={(value) => {
						setFilter(value as ShowListFilter);
					}}
				>
					<List.Dropdown.Item title="All" value="all" />
					<List.Dropdown.Item title="Active" value="active" />
				</List.Dropdown>
			}
		/>
	);
}

function selectActiveFetchList(items: DetailedFetch[]): DetailedFetch[] {
	return items.filter(isFetchListActive);
}
