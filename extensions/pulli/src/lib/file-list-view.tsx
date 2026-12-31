import { Icon, List } from "@raycast/api";
import type { ReactNode } from "react";
import { unreadableCopy } from "./fetch-list-copy";
import { PulliListShell, type PulliListEmptyState, type PulliListLoad } from "./pulli-list-shell";

/// The drill-in a torrent pack and a collection share: one title, one search,
/// one empty state, and one row for the files or items this build can't read.
export function FileListView({
	navigationTitle,
	empty,
	load,
	unreadable,
	children,
}: {
	navigationTitle: string;
	empty: PulliListEmptyState;
	load: PulliListLoad;
	unreadable: number;
	children: ReactNode;
}) {
	return (
		<PulliListShell
			purpose="fileList"
			navigationTitle={navigationTitle}
			searchPlaceholder="Search files…"
			empty={empty}
			load={load}
		>
			{children}
			{unreadable > 0 ? (
				<List.Section title="Needs a newer extension">
					<List.Item icon={Icon.ExclamationMark} title={unreadableCopy(unreadable, "file")} />
				</List.Section>
			) : null}
		</PulliListShell>
	);
}
