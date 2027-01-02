import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  open,
  openExtensionPreferences,
  Widget,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { zoteroOpenPdfUri, zoteroSelectUri } from "../common/library";
import { clearRecentPapers, paperId, readRecentPapers, type Paper } from "../common/recentPapers";

export default function RecentPapers() {
  const { recent_papers: enabled } = getPreferenceValues<Preferences.Widgets.RecentPapers>();
  const { data: snapshot, isLoading, error, revalidate } = usePromise(readRecentPapers, [], { execute: enabled });

  async function reopen(paper: Paper) {
    const latest = await readRecentPapers().catch(() => undefined);
    if (
      latest?.database !== snapshot.database ||
      latest.account !== snapshot.account ||
      !latest.papers.some((p) => paperId(p) === paperId(paper) && p.pdf === paper.pdf)
    ) {
      await revalidate();
      throw new Error("This paper is no longer available.");
    }
    await open(paper.pdf ? zoteroOpenPdfUri(paper, paper.pdf) : zoteroSelectUri(paper));
  }

  async function clear() {
    if (
      await confirmAlert({
        title: "Clear Recent Papers?",
        message: "This removes the widget history and leaves your Zotero library and search order unchanged.",
        primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
      })
    ) {
      await clearRecentPapers();
      if (enabled) await revalidate();
    }
  }

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {!enabled && (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
          {error && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          <Action
            title="Search Database"
            icon={Icon.MagnifyingGlass}
            onAction={() => launchCommand({ name: "commandSearchZotero", type: LaunchType.UserInitiated })}
          />
          {enabled && !error && (
            <Action title="Refresh Recent Papers" icon={Icon.ArrowClockwise} onAction={revalidate} />
          )}
          <Action title="Clear Recent Papers" icon={Icon.Trash} style={Action.Style.Destructive} onAction={clear} />
        </ActionPanel>
      }
    >
      {!enabled ? (
        <Widget.EmptyState title="Recent Papers is off" subtitle="Enable it in extension preferences" />
      ) : error ? (
        <Widget.EmptyState title="Couldn’t load papers" subtitle="Retry or clear recent papers" />
      ) : (
        <Widget.EmptyState title="No recent papers" subtitle="Open a paper in Search Database" />
      )}
      {enabled &&
        !error &&
        snapshot?.papers.map((paper) => {
          const id = `${snapshot.database}:${snapshot.account}:${paperId(paper)}`;
          return (
            <Widget.List.Item
              key={id}
              id={id}
              title={paper.title}
              icon={paper.pdf ? Icon.Document : Icon.Book}
              subtitle={paper.libraryType === "group" ? `Group ${paper.groupID}` : undefined}
              actions={
                <ActionPanel>
                  <Action
                    title={paper.pdf ? "Open PDF in Zotero" : "Open in Zotero"}
                    icon={Icon.ArrowRightCircle}
                    onAction={() => reopen(paper)}
                  />
                </ActionPanel>
              }
            />
          );
        })}
    </Widget.List>
  );
}
