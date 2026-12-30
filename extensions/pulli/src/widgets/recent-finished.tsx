import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { fetchName } from "../lib/display-name";
import { selectFinishedFetches } from "../lib/fetch-projection";
import { listIconFor } from "../lib/fetch-row";
import { hasFileList } from "../lib/fetch-row-copy";
import { canRevealFile, RevealInFinderAction } from "../lib/file-actions";
import { OpenPulliAction } from "../lib/open-pulli-action";
import { listFetches } from "../lib/pulli-client";
import type { DetailedFetch } from "../lib/types";
import { usePoller } from "../lib/use-poller";
import { LaunchPulliCommandAction, WidgetOfflineActions } from "../lib/widget-actions";
import {
	finishedWidgetAccessories,
	isWidgetBlockingError,
	requireReadableFetchList,
	WIDGET_MAX_ITEMS,
	widgetErrorCopy,
} from "../lib/widget-helpers";

const POLL_MS = 5_000;

async function loadRecentFinished(): Promise<DetailedFetch[]> {
	const items = requireReadableFetchList(await listFetches());
	return selectFinishedFetches(items).slice(0, WIDGET_MAX_ITEMS);
}

export default function RecentFinishedWidget() {
	const { data, error, isLoading, refresh } = usePoller(loadRecentFinished, {
		activeMs: POLL_MS,
		idleMs: POLL_MS,
		silent: true,
	});

	const hasError = isWidgetBlockingError(error, data != null);
	const items = !hasError && data != null ? data : [];
	const empty = hasError ? widgetErrorCopy(error) : { title: "No finished fetches" };

	const cardActions = hasError ? (
		<WidgetOfflineActions error={error} onRefresh={refresh} />
	) : (
		<ActionPanel>
			<LaunchPulliCommandAction name="show-finished" />
			<OpenPulliAction />
			<Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
		</ActionPanel>
	);

	return (
		<Widget.List layout="rows" isLoading={isLoading} actions={cardActions}>
			{items.map((item) => (
				<Widget.List.Item
					key={item.id}
					id={item.id}
					icon={listIconFor(item)}
					title={fetchName(item)}
					accessories={finishedWidgetAccessories(item)}
					actions={<FinishedItemActions item={item} />}
				/>
			))}
			<Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
		</Widget.List>
	);
}

function FinishedItemActions({ item }: { item: DetailedFetch }) {
	const revealable = !hasFileList(item) && canRevealFile(item.detail);
	const checksumMismatch = item.detail.checksum_verification === "mismatch";
	const openFile = <Action.Open title="Open File" target={item.detail.path} icon={Icon.Document} />;

	return (
		<ActionPanel>
			{revealable ? (
				<>
					{!checksumMismatch && openFile}
					<RevealInFinderAction path={item.detail.path} />
					{checksumMismatch && <LaunchPulliCommandAction name="show-finished" />}
					{checksumMismatch && openFile}
					<Action.CopyToClipboard title="Copy File Path" content={item.detail.path} />
				</>
			) : (
				<LaunchPulliCommandAction name="show-finished" />
			)}
			<Action.CopyToClipboard title="Copy URL" content={item.url} />
			<OpenPulliAction />
		</ActionPanel>
	);
}
