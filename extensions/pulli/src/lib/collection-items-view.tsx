import { Action, ActionPanel, Alert, Icon, Keyboard, List, confirmAlert } from "@raycast/api";
import type { CollectionSummary } from "./fetch-row-copy";
import { CopySection, FileSection, canRevealFile } from "./file-actions";
import { emptyCollectionDescription, fileListNavigationTitle } from "./file-list-copy";
import { FileListView } from "./file-list-view";
import { formatBytes } from "./format";
import { removeCollectionItem } from "./pulli-client";
import { runAction } from "./run-action";
import type { DetailedCollectionItem, DetailedFetch } from "./types";
import { usePulliCollectionItems } from "./use-pulli-fetches";

/// Drill-in for a collection: its items in the order Core lists them, by ordinal.
/// Each row acts on its own ordinal, so a gap in the list never sends an action
/// to a neighbouring item.
export function CollectionItemsView({ fetch, counts }: { fetch: DetailedFetch; counts: CollectionSummary }) {
	const { items, unreadable, error, isLoading, hasLoaded, refresh } = usePulliCollectionItems(fetch.id);

	return (
		<FileListView
			navigationTitle={fileListNavigationTitle(fetch)}
			empty={{
				icon: Icon.Tray,
				title: "No files yet",
				description: emptyCollectionDescription(counts),
			}}
			load={{ itemCount: items.length + unreadable, error, isLoading, hasLoaded, refresh }}
			unreadable={unreadable}
		>
			{items.map((item) => (
				<CollectionItemRow key={item.ordinal} item={item} fetchId={fetch.id} onChanged={refresh} />
			))}
		</FileListView>
	);
}

function CollectionItemRow({
	item,
	fetchId,
	onChanged,
}: {
	item: DetailedCollectionItem;
	fetchId: string;
	onChanged: () => void;
}) {
	const { completed, size_bytes: size } = item.detail;
	const file = { completed, path: item.path };

	return (
		<List.Item
			title={item.name}
			accessories={size === null ? [] : [{ text: formatBytes(size) }]}
			quickLook={canRevealFile(file) ? { path: item.path, name: item.name } : undefined}
			actions={
				<ActionPanel>
					<FileSection path={item.path} completed={completed} />
					<CopySection url={item.url} path={item.path} />
					<ActionPanel.Section title="Danger">
						<Action
							title="Remove from Pulli"
							icon={Icon.XMarkCircle}
							style={Action.Style.Destructive}
							shortcut={Keyboard.Shortcut.Common.Remove}
							onAction={async () => {
								const ok = await confirmAlert({
									title: "Remove from Pulli?",
									message: completed
										? "Removes this file from Pulli. Your finished file stays on disk."
										: "Removes this file from Pulli and discards any partial progress.",
									primaryAction: {
										title: "Remove from Pulli",
										style: Alert.ActionStyle.Destructive,
									},
								});
								if (ok) {
									await runAction(() => removeCollectionItem(fetchId, item.ordinal), onChanged);
								}
							}}
						/>
					</ActionPanel.Section>
				</ActionPanel>
			}
		/>
	);
}
