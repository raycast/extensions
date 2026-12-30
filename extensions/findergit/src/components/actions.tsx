import { Action, ActionPanel, getPreferenceValues, Icon, Keyboard, open, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { Repository } from "../lib/documents";
import { openFinderGit, openInFinderGit } from "../lib/findergit";
import { checksPage, NoWebPage, webPageOf } from "../lib/remote";
import { nameOf } from "../lib/repos";
import { say } from "./say";

async function show(path: string, view?: "changes") {
  // FinderGit may have to start first
  const toast = await showToast({ style: Toast.Style.Animated, title: "Opening in FinderGit" });
  try {
    await openInFinderGit(path, view);
    // an animated one stays until it is taken away, and would be there when Raycast comes back
    await toast.hide();
  } catch (error) {
    await say(error);
  }
}

async function visit(repository: Repository, pageOf: (home: string) => string) {
  try {
    await open(pageOf(await webPageOf(repository)));
  } catch (error) {
    await showFailureToast(error, {
      title: error instanceof NoWebPage ? "No Web Page to Open" : "Could Not Open Its Web Page",
    });
  }
}

export const OpenFinderGitAction = () => (
  <Action
    title="Open FinderGit"
    icon={Icon.AppWindow}
    onAction={() => openFinderGit().catch((error) => showFailureToast(error, { title: "Could Not Open FinderGit" }))}
  />
);

export const RefreshAction = (props: { onRefresh: () => void }) => (
  <Action
    title="Refresh"
    icon={Icon.ArrowClockwise}
    onAction={props.onRefresh}
    shortcut={Keyboard.Shortcut.Common.Refresh}
  />
);

/** For a list with nothing in it, or one that is not of now. */
export const OpenAndRefreshPanel = (props: { onRefresh: () => void }) => (
  <ActionPanel>
    <OpenFinderGitAction />
    <RefreshAction onRefresh={props.onRefresh} />
  </ActionPanel>
);

type Props = { repository: Repository; showsPane: boolean; onTogglePane: () => void; onRefresh: () => void };

export function RepositoryActions({ repository, showsPane, onTogglePane, onRefresh }: Props) {
  const { editor, terminal } = getPreferenceValues<Preferences>();
  const { path, name, branch, changes, checks, checksBranch } = repository;
  return (
    <ActionPanel title={nameOf(repository)}>
      <ActionPanel.Section>
        <Action title="Open in FinderGit" icon="extension-icon.png" onAction={() => show(path)} />
        {changes !== 0 && (
          <Action title="Show Changes in FinderGit" icon={Icon.Pencil} onAction={() => show(path, "changes")} />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {editor && (
          <Action.Open
            title={`Open in ${editor.name}`}
            icon={{ fileIcon: editor.path }}
            target={path}
            application={editor}
            shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
          />
        )}
        {terminal && (
          <Action.Open
            title={`Open in ${terminal.name}`}
            icon={{ fileIcon: terminal.path }}
            target={path}
            application={terminal}
            shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
          />
        )}
        <Action.OpenWith path={path} shortcut={Keyboard.Shortcut.Common.OpenWith} />
        <Action.ShowInFinder path={path} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Open Web Page"
          icon={Icon.Globe}
          onAction={() => visit(repository, (home) => home)}
          shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
        />
        {checks && checksBranch && (
          <Action
            title="Open Checks on GitHub"
            icon={Icon.CheckCircle}
            onAction={() => visit(repository, (home) => checksPage(home, checksBranch))}
            shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard title="Copy Path" content={path} shortcut={Keyboard.Shortcut.Common.CopyPath} />
        <Action.CopyToClipboard title="Copy Name" content={name} shortcut={Keyboard.Shortcut.Common.CopyName} />
        {branch && <Action.CopyToClipboard title="Copy Branch" content={branch} />}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title={showsPane ? "Hide Details" : "Show Details"}
          icon={Icon.AppWindowSidebarRight}
          onAction={onTogglePane}
          shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
        />
        <RefreshAction onRefresh={onRefresh} />
        <OpenFinderGitAction />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
