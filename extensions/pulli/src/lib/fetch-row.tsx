import { Action, ActionPanel, Alert, Color, Icon, type Image, Keyboard, List, confirmAlert } from "@raycast/api";
import { getProgressIcon } from "@raycast/utils";
import type { ReactNode } from "react";
import { fetchName } from "./display-name";
import { CopySection, FileSection, canRevealFile } from "./file-actions";
import {
	canControlFetch,
	canFetchAgainFromScratch,
	canMoveFetchToTrash,
	fetchRowSubtitle,
	fileListCountLabel,
	hasFileList,
	hasPartialProgress,
	needsPulliHandoff,
} from "./fetch-row-copy";
import { fetchSize, productStatus, progressPercent, type ProductFetchStatus } from "./fetch-projection";
import { isStoppedHalt, isWaitingHalt } from "./halt-reason";
import { OpenPulliAction } from "./open-pulli-action";
import { removeFetch, startFetch, stopFetch } from "./pulli-client";
import { runAction } from "./run-action";
import type { DetailedFetch } from "./types";

interface FetchRowProps {
	item: DetailedFetch;
	onChanged: () => void;
	/**
	 * Optional push target for a collection or torrent pack. Show Fetches / Show
	 * Finished pass its file list; Show Contents omits this so nested
	 * parents do not re-push.
	 */
	fileListView?: ReactNode;
}

function FetchRowActions({
	item,
	onChanged,
	fileListView,
}: {
	item: DetailedFetch;
	onChanged: () => void;
	fileListView?: ReactNode;
}) {
	const handsOffToPulli = needsPulliHandoff(item);
	const canRedownload = !hasFileList(item) && canFetchAgainFromScratch(item);
	const showControl = canControlFetch(item);
	const showContents = hasFileList(item) && fileListView != null;
	const openPulli = <OpenPulliAction shortcut={{ modifiers: ["cmd", "shift"], key: "m" }} />;
	const controlsSeeding = item.seeding != null;
	const fileSection = (
		<FileSection
			path={item.detail.path}
			completed={item.detail.completed}
			checksumMismatch={item.detail.checksum_verification === "mismatch"}
		/>
	);

	return (
		<ActionPanel>
			{/* ↵ opens a finished torrent. Seeding is a side control: starting or
			    stopping it by accident would save that choice. */}
			{controlsSeeding && fileSection}

			{/* Core flags first so ↵ lands on Start / Stop / Start over / Open Pulli.
			    Show Contents stays inspection for a file list — it must not
			    replace Start on a startable parent. */}
			{(showControl || canRedownload || showContents) && (
				<ActionPanel.Section title="Control">
					{/* A Pulli handoff comes first so Enter opens the Mac app. */}
					{handsOffToPulli && openPulli}
					{item.detail.startable && (
						<Action
							title={controlsSeeding ? "Start Seeding" : "Start"}
							icon={Icon.Play}
							shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
							onAction={() => runAction(() => startFetch(item.id), onChanged)}
						/>
					)}
					{item.detail.stoppable && (
						<Action
							title={controlsSeeding ? "Stop Seeding" : "Stop"}
							icon={Icon.Pause}
							shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
							onAction={() => runAction(() => stopFetch(item.id), onChanged)}
						/>
					)}
					{canRedownload && (
						<Action
							title="Start over"
							icon={Icon.ArrowClockwise}
							style={Action.Style.Destructive}
							shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
							onAction={async () => {
								const ok = await confirmAlert({
									title: "Start over?",
									message: "Discards any partial progress and starts this fetch over from zero.",
									primaryAction: {
										title: "Start over",
										style: Alert.ActionStyle.Destructive,
									},
								});
								if (ok) {
									await runAction(() => startFetch(item.id, { force: true }), onChanged);
								}
							}}
						/>
					)}
					{showContents && fileListView != null && (
						<Action.Push title="Show Contents" icon={Icon.Folder} target={fileListView} />
					)}
				</ActionPanel.Section>
			)}

			{!controlsSeeding && fileSection}

			{/* Always ahead of Danger, so ↵ never removes a row that has nothing else to offer. */}
			{!handsOffToPulli && <ActionPanel.Section>{openPulli}</ActionPanel.Section>}

			<ActionPanel.Section title="Danger">
				{/* A collection included: core remove cascades children. */}
				<Action
					title="Remove from Pulli"
					icon={Icon.XMarkCircle}
					style={Action.Style.Destructive}
					shortcut={Keyboard.Shortcut.Common.Remove}
					onAction={async () => {
						const ok = await confirmAlert({
							title: "Remove from Pulli?",
							message: item.detail.completed
								? "Removes this fetch from Pulli. Your finished file stays on disk."
								: "Removes this fetch from Pulli and discards any partial progress.",
							primaryAction: {
								title: "Remove from Pulli",
								style: Alert.ActionStyle.Destructive,
							},
						});
						if (ok) {
							await runAction(() => removeFetch(item.id, "keep"), onChanged);
						}
					}}
				/>
				{canMoveFetchToTrash(item) && (
					<Action
						title="Move to Trash"
						icon={Icon.Trash}
						style={Action.Style.Destructive}
						shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
						onAction={async () => {
							// The file is recoverable from macOS Trash. We still
							// confirm because the action *looks* like "delete".
							const ok = await confirmAlert({
								title: "Move file to Trash?",
								message: "The fetch file goes to macOS Trash and can be restored from there.",
								primaryAction: {
									title: "Move to Trash",
									style: Alert.ActionStyle.Destructive,
								},
							});
							if (ok) {
								await runAction(() => removeFetch(item.id, "trash"), onChanged);
							}
						}}
					/>
				)}
			</ActionPanel.Section>

			<CopySection url={item.url} path={item.detail.path} />
		</ActionPanel>
	);
}

export function FetchRow({ item, onChanged, fileListView }: FetchRowProps) {
	const title = fetchName(item);

	return (
		<List.Item
			title={title}
			subtitle={fetchRowSubtitle(item)}
			icon={listIconFor(item)}
			accessories={formatAccessories(item)}
			quickLook={canRevealFile(item.detail) ? { path: item.detail.path, name: title } : undefined}
			actions={<FetchRowActions item={item} onChanged={onChanged} fileListView={fileListView} />}
		/>
	);
}

function iconForProgress(item: DetailedFetch): Image.ImageLike {
	return getProgressIcon(progressPercent(item) / 100, Color.Blue);
}

function iconForDone(): Image.ImageLike {
	return { source: Icon.Checkmark, tintColor: Color.Green };
}

function iconForConnecting(): Image.ImageLike {
	return { source: Icon.Globe, tintColor: Color.Blue };
}

/// The same ring in grey: how far it got, without reading as running.
function iconForPartial(item: DetailedFetch): Image.ImageLike {
	return getProgressIcon(progressPercent(item) / 100, Color.SecondaryText);
}

function iconForVacant(item: DetailedFetch): Image.ImageLike {
	if (item.detail.remedy !== "none") return { source: Icon.ExclamationMark, tintColor: Color.Red };
	if (hasPartialProgress(item)) return iconForPartial(item);
	return { source: Icon.Document, tintColor: Color.SecondaryText };
}

const STATUS_ICON = {
	fetching: iconForProgress,
	retrying: iconForConnecting,
	fetched: iconForDone,
	seeding: iconForDone,
	queued: () => ({ source: Icon.Clock, tintColor: Color.Yellow }),
	connecting: iconForConnecting,
	preparing: () => ({ source: Icon.Link, tintColor: Color.SecondaryText }),
	"awaiting-input": () => ({ source: Icon.QuestionMark, tintColor: Color.Orange }),
	"seal-queued": () => ({ source: Icon.Clock, tintColor: Color.Blue }),
	sealing: () => ({ source: Icon.Cog, tintColor: Color.Blue }),
	"deliver-queued": () => ({ source: Icon.Clock, tintColor: Color.Blue }),
	delivering: () => ({ source: Icon.Cog, tintColor: Color.Blue }),
	stopping: () => ({ source: Icon.Stop, tintColor: Color.SecondaryText }),
	unsealed: iconForVacant,
	ready: iconForVacant,
	fresh: iconForVacant,
} as const satisfies Record<ProductFetchStatus, (item: DetailedFetch) => Image.ImageLike>;

function formatAccessories(item: DetailedFetch): List.Item.Accessory[] {
	const countLabel = fileListCountLabel(item);
	if (countLabel !== null) return [{ text: countLabel }];
	const size = fetchSize(item);
	return size && item.detail.lifecycle.stage !== "done" ? [{ text: size }] : [];
}

export function listIconFor(item: DetailedFetch): Image.ImageLike {
	// Finished files get the real Finder thumbnail / type icon.
	if (!hasFileList(item) && canRevealFile(item.detail)) {
		return { fileIcon: item.detail.path };
	}
	return statusIconFor(item);
}

function statusIconFor(item: DetailedFetch): Image.ImageLike {
	if (item.detail.remedy === "self_healing") {
		return { source: Icon.WifiDisabled, tintColor: Color.Orange };
	}
	if (!isStoppedHalt(item.detail.halt_kind)) {
		// The schedule or a slot will start it again, so it is waiting, not failed.
		if (isWaitingHalt(item.detail.halt_kind)) {
			if (hasPartialProgress(item)) return iconForPartial(item);
			return { source: Icon.Clock, tintColor: Color.SecondaryText };
		}
		if (item.detail.error) {
			return { source: Icon.ExclamationMark, tintColor: Color.Red };
		}
	}
	if (hasFileList(item)) {
		return { source: Icon.Folder, tintColor: Color.SecondaryText };
	}
	return STATUS_ICON[productStatus(item.detail.lifecycle)](item);
}
