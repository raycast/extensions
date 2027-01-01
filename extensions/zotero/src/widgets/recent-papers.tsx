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
import { useEffect, useRef, useState } from "react";
import { zoteroOpenPdfUri, zoteroSelectUri } from "../common/library";
import { clearRecentPapers, paperId, readRecentPapers, type Paper, type Snapshot } from "../common/recentPapers";

export default function RecentPapers() {
  const { recent_papers: enabled } = getPreferenceValues<Preferences.Widgets.RecentPapers>();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [loading, setLoading] = useState(enabled);
  const [failed, setFailed] = useState(false);

  const revision = useRef(0);
  async function reload() {
    const request = ++revision.current;
    setLoading(true);
    try {
      const current = await readRecentPapers();
      if (request !== revision.current) return;
      setSnapshot(current);
      setFailed(false);
    } catch {
      if (request !== revision.current) return;
      setSnapshot(undefined);
      setFailed(true);
    } finally {
      if (request === revision.current) setLoading(false);
    }
  }

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled]);

  async function reopen(paper: Paper) {
    const latest = await readRecentPapers().catch(() => undefined);
    if (
      latest?.database !== snapshot.database ||
      latest.account !== snapshot.account ||
      !latest.papers.some((p) => paperId(p) === paperId(paper) && p.pdf === paper.pdf)
    ) {
      await reload();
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
      await reload();
    }
  }

  return (
    <Widget.List
      layout="rows"
      isLoading={loading}
      actions={
        <ActionPanel>
          {!enabled && (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
          {failed && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={reload} />}
          <Action
            title="Search Database"
            icon={Icon.MagnifyingGlass}
            onAction={() => launchCommand({ name: "commandSearchZotero", type: LaunchType.UserInitiated })}
          />
          {enabled && !failed && <Action title="Refresh Recent Papers" icon={Icon.ArrowClockwise} onAction={reload} />}
          <Action title="Clear Recent Papers" icon={Icon.Trash} style={Action.Style.Destructive} onAction={clear} />
        </ActionPanel>
      }
    >
      {!enabled ? (
        <Widget.EmptyState title="Recent Papers is off" subtitle="Enable it in extension preferences" />
      ) : failed ? (
        <Widget.EmptyState title="Couldn’t load papers" subtitle="Retry or clear recent papers" />
      ) : (
        <Widget.EmptyState title="No recent papers" subtitle="Open a paper in Search Database" />
      )}
      {enabled &&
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
