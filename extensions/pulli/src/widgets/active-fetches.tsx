import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { AddFromClipboardAction } from "../lib/add-from-clipboard-action";
import { fetchName } from "../lib/display-name";
import { listIconFor } from "../lib/fetch-row";
import { needsPulliHandoff } from "../lib/fetch-row-copy";
import { OpenPulliAction } from "../lib/open-pulli-action";
import { listFetches, startFetch, stopFetch } from "../lib/pulli-client";
import { runAction } from "../lib/run-action";
import type { DetailedFetch } from "../lib/types";
import { usePoller } from "../lib/use-poller";
import { LaunchPulliCommandAction, WidgetOfflineActions } from "../lib/widget-actions";
import {
	activeWidgetAccessories,
	isWidgetBlockingError,
	requireReadableFetchList,
	selectActiveWidgetFetches,
	widgetErrorCopy,
} from "../lib/widget-helpers";

const ACTIVE_POLL_MS = 2_000;
const IDLE_POLL_MS = 8_000;

async function loadActiveFetches(): Promise<DetailedFetch[]> {
	const items = requireReadableFetchList(await listFetches());
	return selectActiveWidgetFetches(items);
}

export default function ActiveFetchesWidget() {
	const { data, error, isLoading, refresh } = usePoller(loadActiveFetches, {
		activeMs: ACTIVE_POLL_MS,
		idleMs: IDLE_POLL_MS,
		isActive: (items) => items.some((item) => item.detail.lifecycle.is_active),
		silent: true,
	});

	const hasError = isWidgetBlockingError(error, data != null);
	const items = !hasError && data != null ? data : [];
	const empty = hasError ? widgetErrorCopy(error) : { title: "No active fetches" };

	const cardActions = hasError ? (
		<WidgetOfflineActions error={error} onRefresh={refresh} />
	) : (
		<ActionPanel>
			<LaunchPulliCommandAction name="show-fetches" />
			<AddFromClipboardAction />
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
					accessories={activeWidgetAccessories(item)}
					actions={<ActiveItemActions item={item} onChanged={refresh} />}
				/>
			))}
			<Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
		</Widget.List>
	);
}

function ActiveItemActions({ item, onChanged }: { item: DetailedFetch; onChanged: () => void }) {
	const handsOff = needsPulliHandoff(item);

	return (
		<ActionPanel>
			{handsOff && <OpenPulliAction />}
			{item.detail.stoppable && (
				<Action title="Stop" icon={Icon.Pause} onAction={() => runAction(() => stopFetch(item.id), onChanged)} />
			)}
			{item.detail.startable && (
				<Action title="Start" icon={Icon.Play} onAction={() => runAction(() => startFetch(item.id), onChanged)} />
			)}
			<LaunchPulliCommandAction name="show-fetches" />
			{!handsOff && <OpenPulliAction />}
		</ActionPanel>
	);
}
