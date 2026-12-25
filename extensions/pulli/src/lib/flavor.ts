import { homedir } from "node:os";
import { join } from "node:path";
import { environment } from "@raycast/api";

// Mirrors `AppFlavor.dataDirectoryName` / URL schemes from
// `app/swift-shell/Packages/PulliCore/Sources/PulliCoreInterface/AppFlavor.swift`
// and `app/swift-shell/Project.swift`.

type PulliFlavor = "production" | "development";

const FLAVOR_META: Record<PulliFlavor, { dataDirectory: string; scheme: string }> = {
	production: { dataDirectory: "Pulli", scheme: "pulli" },
	development: { dataDirectory: "Pulli-dev", scheme: "pulli-dev" },
};

/// `ray develop` talks to the DEBUG app, an installed extension to the released one.
function currentFlavor(): PulliFlavor {
	return environment.isDevelopment ? "development" : "production";
}

/// Unix socket the active Pulli build serves its v1 API on.
export function getSocketPath(): string {
	const { dataDirectory } = FLAVOR_META[currentFlavor()];
	return join(homedir(), "Library/Application Support", dataDirectory, "pulli-api.sock");
}

/// Deep-link that wakes the active Pulli build.
export function getWakeURL(): string {
	return `${FLAVOR_META[currentFlavor()].scheme}://`;
}

/// Deep-link that opens Pulli's Preferences on the CLI & local integrations
/// switch, the one thing that makes Pulli listen.
export function getConnectedAppsURL(): string {
	return `${FLAVOR_META[currentFlavor()].scheme}://settings/connected-apps`;
}

/// Deep-link that opens Pulli's Preferences on the Scheduler tab.
export function getSchedulerSettingsURL(): string {
	return `${FLAVOR_META[currentFlavor()].scheme}://settings/scheduler`;
}
