import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { AddFromClipboardAction } from "../lib/add-from-clipboard-action";
import { formatSpeed } from "../lib/format";
import { OpenPulliAction } from "../lib/open-pulli-action";
import { listFetches } from "../lib/pulli-client";
import { usePoller } from "../lib/use-poller";
import { LaunchPulliCommandAction, WidgetOfflineActions } from "../lib/widget-actions";
import {
	buildOverviewStats,
	isWidgetBlockingError,
	type OverviewStats,
	requireReadableFetchList,
	widgetErrorCopy,
} from "../lib/widget-helpers";

const ACTIVE_POLL_MS = 2_000;
const IDLE_POLL_MS = 10_000;

async function loadOverviewStats(): Promise<OverviewStats> {
	const items = requireReadableFetchList(await listFetches());
	return buildOverviewStats(items);
}

export default function FetchesOverviewWidget() {
	const { data, error, isLoading, refresh } = usePoller(loadOverviewStats, {
		activeMs: ACTIVE_POLL_MS,
		idleMs: IDLE_POLL_MS,
		isActive: (stats) => stats.activeCount > 0,
		silent: true,
	});

	const hasError = isWidgetBlockingError(error, data != null);
	const stats = !hasError ? data : null;
	const empty = hasError ? widgetErrorCopy(error) : { title: "Pulli", subtitle: "Waiting for Pulli" };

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
		<Widget.Stats isLoading={isLoading} actions={cardActions}>
			{stats != null && (
				<>
					<Widget.Stats.Item
						id="active"
						title="Active Fetches"
						value={String(stats.activeCount)}
						fraction={stats.activeFraction}
						color={stats.activeFraction !== undefined ? Color.Blue : undefined}
						actions={
							<ActionPanel>
								<LaunchPulliCommandAction name="show-fetches" />
								<AddFromClipboardAction />
							</ActionPanel>
						}
					/>
					<Widget.Stats.Item
						id="speed"
						title="Fetch Speed"
						value={stats.totalSpeedBps > 0 ? formatSpeed(stats.totalSpeedBps) : "Idle"}
						actions={
							<ActionPanel>
								<LaunchPulliCommandAction name="show-fetches" />
							</ActionPanel>
						}
					/>
					<Widget.Stats.Item
						id="scheduled"
						title="Scheduled Fetches"
						value={String(stats.scheduledCount)}
						actions={
							<ActionPanel>
								<LaunchPulliCommandAction name="scheduler" />
								<LaunchPulliCommandAction name="show-fetches" />
							</ActionPanel>
						}
					/>
					<Widget.Stats.Item
						id="finished"
						title="Finished Fetches"
						value={String(stats.finishedCount)}
						actions={
							<ActionPanel>
								<LaunchPulliCommandAction name="show-finished" />
							</ActionPanel>
						}
					/>
				</>
			)}
			<Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
		</Widget.Stats>
	);
}
