import type { ReactElement } from "react";
import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { getConnectedAppsURL } from "./flavor";
import { OpenPulliAction, openPulliURL } from "./open-pulli-action";
import { hasTimedOut, isNotListening, needsPulliUpdate, PulliError } from "./pulli-error";
import { match } from "ts-pattern";

export type PulliGatePurpose = "list" | "finished" | "fileList" | "scheduler";

interface PulliGateProps {
	error: unknown;
	onRetry: () => void;
	purpose: PulliGatePurpose;
	navigationTitle?: string;
	searchPlaceholder?: string;
}

/// Shared offline / update empty states. Returns null when the list
/// can render its own content. Call as a function, not as JSX — JSX is
/// always a non-null element even when the component would render null.
export function pulliGate({
	error,
	onRetry,
	purpose,
	navigationTitle,
	searchPlaceholder,
}: PulliGateProps): ReactElement | null {
	const placeholder = searchPlaceholder ?? searchPlaceholderFor(purpose);
	if (isNotListening(error)) {
		return (
			<RetryView
				navigationTitle={navigationTitle}
				searchPlaceholder={placeholder}
				title="Pulli isn't listening"
				description={notListeningDescription(purpose)}
				onRetry={onRetry}
				offersSettings
			/>
		);
	}

	if (hasTimedOut(error) && error instanceof PulliError) {
		return (
			<RetryView
				navigationTitle={navigationTitle}
				searchPlaceholder={placeholder}
				title="Pulli timed out"
				description={error.message}
				onRetry={onRetry}
			/>
		);
	}

	if (needsPulliUpdate(error) && error instanceof PulliError) {
		return (
			<RetryView
				navigationTitle={navigationTitle}
				searchPlaceholder={placeholder}
				title="Update Pulli"
				description={error.message}
				onRetry={onRetry}
			/>
		);
	}

	return null;
}

function RetryView({
	title,
	description,
	onRetry,
	navigationTitle,
	searchPlaceholder,
	offersSettings = false,
}: {
	title: string;
	description: string;
	onRetry: () => void;
	navigationTitle?: string;
	searchPlaceholder: string;
	/// Adds the action that lands on the switch that makes Pulli listen.
	offersSettings?: boolean;
}) {
	return (
		<List navigationTitle={navigationTitle} isLoading={false} searchBarPlaceholder={searchPlaceholder}>
			<List.EmptyView
				icon={Icon.AppWindow}
				title={title}
				description={description}
				actions={
					<ActionPanel>
						{offersSettings && (
							<Action title="Open Preferences" icon={Icon.Gear} onAction={() => openPulliURL(getConnectedAppsURL())} />
						)}
						<OpenPulliAction />
						<Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
					</ActionPanel>
				}
			/>
		</List>
	);
}

/// Pulli serves Raycast only while it's open with CLI & local integrations on.
function notListeningDescription(purpose: PulliGatePurpose): string {
	const turnOn = "open Pulli and turn on CLI & local integrations in Preferences → Connected apps. It needs Pulli Pro.";
	return match(purpose)
		.with("finished", () => {
			return `To list finished fetches from Raycast, ${turnOn}`;
		})
		.with("scheduler", () => {
			return `To control the fetch scheduler from Raycast, ${turnOn}`;
		})
		.with("fileList", "list", () => {
			return `To list and control fetches from Raycast, ${turnOn}`;
		})
		.exhaustive();
}

function searchPlaceholderFor(purpose: PulliGatePurpose): string {
	return match(purpose)
		.with("finished", () => "Search finished fetches…")
		.with("fileList", () => "Search files…")
		.with("scheduler", () => "Pulli Scheduler")
		.with("list", () => "Search fetches…")
		.exhaustive();
}
