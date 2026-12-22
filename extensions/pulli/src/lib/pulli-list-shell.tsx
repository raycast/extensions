import type { ReactElement, ReactNode } from "react";
import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { listErrorCopy } from "./fetch-list-copy";
import { OpenPulliAction } from "./open-pulli-action";
import { PulliError } from "./pulli-error";
import { pulliGate, type PulliGatePurpose } from "./pulli-gate";
import { pulliListSurface } from "./pulli-list-surface";

export interface PulliListEmptyState {
	icon: Icon;
	title: string;
	description: string;
	/// Runs on Enter, ahead of Open Pulli.
	action?: ReactElement;
}

export interface PulliListLoad {
	itemCount: number;
	error: unknown;
	isLoading: boolean;
	hasLoaded: boolean;
	refresh: () => void;
}

interface PulliListShellProps {
	purpose: PulliGatePurpose;
	searchPlaceholder: string;
	empty: PulliListEmptyState;
	load: PulliListLoad;
	navigationTitle?: string;
	searchBarAccessory?: List.Props["searchBarAccessory"];
	children: ReactNode;
}

/// The states every Pulli list shares: reconnect or offline gate, first-load
/// error, empty, loading, and rows. The caller owns the data and the rows.
export function PulliListShell({
	purpose,
	searchPlaceholder,
	empty,
	load,
	navigationTitle,
	searchBarAccessory,
	children,
}: PulliListShellProps) {
	const gate = pulliGate({ error: load.error, onRetry: load.refresh, purpose, navigationTitle, searchPlaceholder });
	if (gate != null) return gate;

	const surface = pulliListSurface({
		isLoading: load.isLoading,
		itemCount: load.itemCount,
		error: load.error,
		hasLoaded: load.hasLoaded,
	});

	if (surface === "error") {
		const loadError = listErrorCopy(purpose);
		return (
			<List
				navigationTitle={navigationTitle}
				isLoading={false}
				searchBarPlaceholder={searchPlaceholder}
				searchBarAccessory={searchBarAccessory}
			>
				<List.EmptyView
					icon={Icon.ExclamationMark}
					title={loadError.title}
					description={load.error instanceof PulliError ? load.error.message : loadError.fallback}
					actions={
						<ActionPanel>
							<Action title="Try Again" icon={Icon.ArrowClockwise} onAction={load.refresh} />
							<OpenPulliAction />
						</ActionPanel>
					}
				/>
			</List>
		);
	}

	if (surface === "empty") {
		return (
			<List
				navigationTitle={navigationTitle}
				isLoading={false}
				searchBarPlaceholder={searchPlaceholder}
				searchBarAccessory={searchBarAccessory}
			>
				<List.EmptyView
					icon={empty.icon}
					title={empty.title}
					description={empty.description}
					actions={
						<ActionPanel>
							{empty.action}
							<OpenPulliAction />
						</ActionPanel>
					}
				/>
			</List>
		);
	}

	return (
		<List
			navigationTitle={navigationTitle}
			isLoading={surface === "loading"}
			searchBarPlaceholder={searchPlaceholder}
			searchBarAccessory={searchBarAccessory}
		>
			{children}
		</List>
	);
}
