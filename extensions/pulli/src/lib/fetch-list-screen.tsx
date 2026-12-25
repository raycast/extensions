import { ActionPanel, Icon, List } from "@raycast/api";
import type { ReactElement } from "react";
import { CollectionItemsView } from "./collection-items-view";
import { unreadableCopy } from "./fetch-list-copy";
import { FetchRow } from "./fetch-row";
import { packFileStateLabel, packSelectionCopy, type TorrentPackSummary } from "./fetch-row-copy";
import { emptyFileListDescription, fileListNavigationTitle } from "./file-list-copy";
import { FileListView } from "./file-list-view";
import { formatBytes } from "./format";
import { OpenPulliAction } from "./open-pulli-action";
import type { PulliGatePurpose } from "./pulli-gate";
import { PulliListShell, type PulliListEmptyState } from "./pulli-list-shell";
import { usePulliList, usePulliPackFiles } from "./use-pulli-fetches";
import type { DetailedFetch } from "./types";
import { match } from "ts-pattern";

export interface FetchListSection {
	key: string;
	title: string;
	items: DetailedFetch[];
}

interface FetchListScreenProps {
	purpose: PulliGatePurpose;
	searchPlaceholder: string;
	empty: PulliListEmptyState;
	select?: (items: DetailedFetch[]) => DetailedFetch[];
	sections?: (items: DetailedFetch[]) => FetchListSection[];
	searchBarAccessory?: List.Props["searchBarAccessory"];
	navigationTitle?: string;
}

/// Shared list for Show Fetches / Show Finished / Show Contents.
/// Callers own filtering, optional sectioning, and parent empty copy;
/// the list states come from `PulliListShell`.
export function FetchListScreen({
	purpose,
	searchPlaceholder,
	empty,
	select,
	sections,
	searchBarAccessory,
	navigationTitle,
}: FetchListScreenProps) {
	const { items, unreadable, error, isLoading, hasLoaded, refresh } = usePulliList();
	const selected = select == null ? items : select(items);
	const sectioned = sections?.(selected);

	const row = (item: DetailedFetch) => (
		<FetchRow key={item.id} item={item} onChanged={refresh} fileListView={fileListViewOf(item)} />
	);

	return (
		<PulliListShell
			purpose={purpose}
			navigationTitle={navigationTitle}
			searchPlaceholder={searchPlaceholder}
			searchBarAccessory={searchBarAccessory}
			empty={empty}
			load={{ itemCount: selected.length + unreadable, error, isLoading, hasLoaded, refresh }}
		>
			{sectioned != null
				? sectioned.map((section) => (
						<List.Section key={section.key} title={section.title}>
							{section.items.map(row)}
						</List.Section>
					))
				: selected.map(row)}
			{unreadable > 0 ? (
				<List.Section title="Needs a newer extension">
					<List.Item icon={Icon.ExclamationMark} title={unreadableCopy(unreadable)} />
				</List.Section>
			) : null}
		</PulliListShell>
	);
}

/// Pushed drill-in for a row with a file list: a collection lists its items, a
/// torrent pack lists its files. Both read their contents on their own, so rows
/// stay live while the parent list is not visible. A single download has none.
function fileListViewOf(item: DetailedFetch): ReactElement | undefined {
	return match(item.detail.contents)
		.with(null, () => {
			return undefined;
		})
		.with({ kind: "torrent_pack" }, (summary) => {
			return <PackFilesView pack={item} summary={summary} />;
		})
		.with({ kind: "collection" }, (counts) => {
			return <CollectionItemsView fetch={item} counts={counts} />;
		})
		.exhaustive();
}

/// Drill-in for a torrent pack: its files, read-only. Which files are selected
/// changes in Pulli, so a row's one action opens it there.
function PackFilesView({ pack, summary }: { pack: DetailedFetch; summary: TorrentPackSummary }) {
	const { files, unreadable, error, isLoading, hasLoaded, refresh } = usePulliPackFiles(pack.id);

	return (
		<FileListView
			navigationTitle={fileListNavigationTitle(pack)}
			empty={{
				icon: Icon.Tray,
				title: "No files yet",
				description: emptyFileListDescription(summary.file_count),
			}}
			load={{ itemCount: files.length + unreadable, error, isLoading, hasLoaded, refresh }}
			unreadable={unreadable}
		>
			<List.Section title="Files" subtitle={packSelectionCopy(summary) ?? undefined}>
				{files.map((file) => (
					<List.Item
						key={file.index}
						title={file.path}
						accessories={[{ text: formatBytes(file.size_bytes) }, { text: packFileStateLabel(file) }]}
						actions={
							<ActionPanel>
								<OpenPulliAction />
							</ActionPanel>
						}
					/>
				))}
			</List.Section>
		</FileListView>
	);
}
