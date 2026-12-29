import { Action, ActionPanel, Icon, Keyboard, showInFinder } from "@raycast/api";
import { showErrorToast } from "./error-toast";

/// A file is on disk once Core marks it completed and names its path. Open,
/// Reveal and Quick Look need that, so a line and a collection item share the rule.
export function canRevealFile(file: { completed: boolean; path: string }): boolean {
	return file.completed && file.path.length > 0;
}

export function RevealInFinderAction({ path, shortcut }: { path: string; shortcut?: Keyboard.Shortcut }) {
	return (
		<Action
			title="Reveal in Finder"
			icon={Icon.Finder}
			shortcut={shortcut}
			onAction={async () => {
				try {
					await showInFinder(path);
				} catch (error) {
					await showErrorToast(error);
				}
			}}
		/>
	);
}

/// Open, reveal and Quick Look for a file on disk. Nothing is listed for a file
/// that is still downloading or has no path yet. A checksum mismatch puts
/// Reveal in Finder first so Enter never launches unverified bytes directly.
export function FileSection({
	path,
	completed,
	checksumMismatch = false,
}: {
	path: string;
	completed: boolean;
	checksumMismatch?: boolean;
}) {
	if (!canRevealFile({ completed, path })) return null;
	const openFile = (
		<Action.Open title="Open File" target={path} icon={Icon.Document} shortcut={Keyboard.Shortcut.Common.Open} />
	);
	return (
		<ActionPanel.Section title="File">
			{!checksumMismatch && openFile}
			<RevealInFinderAction path={path} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
			{checksumMismatch && openFile}
			<Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
		</ActionPanel.Section>
	);
}

/// Copy URL, and the file path when there is one.
export function CopySection({ url, path }: { url: string; path: string }) {
	return (
		<ActionPanel.Section title="Copy">
			<Action.CopyToClipboard title="Copy URL" content={url} shortcut={Keyboard.Shortcut.Common.Copy} />
			{path.length > 0 && (
				<Action.CopyToClipboard title="Copy File Path" content={path} shortcut={Keyboard.Shortcut.Common.CopyPath} />
			)}
		</ActionPanel.Section>
	);
}
