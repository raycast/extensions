import { Action, ActionPanel, Color, Icon, Keyboard, List, closeMainWindow, showHUD } from "@raycast/api";
import { getFavicon, usePromise } from "@raycast/utils";
import { ClosedTab, listClosedTabs, removeClosedTabs } from "./actions/closed-log";
import { formatMarkdownLink } from "./actions/tab-actions";
import { reopenUrls } from "./actions/tabs";

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function ago(timestamp: number) {
  const minutes = Math.max(0, Math.round((Date.now() - timestamp) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

/** Reopen tabs that were closed by Chrome Actions, one by one or a whole batch. */
export default function RestoreClosedTabs() {
  const { data: closed = [], isLoading, revalidate } = usePromise(listClosedTabs);

  const batches: ClosedTab[][] = [];
  for (const entry of closed) {
    const last = batches[batches.length - 1];
    if (last && last[0].batchId === entry.batchId) last.push(entry);
    else batches.push([entry]);
  }

  async function reopen(entries: ClosedTab[]) {
    await closeMainWindow({ clearRootSearch: true });
    try {
      const byProfile = new Map<string, ClosedTab[]>();
      for (const entry of entries) {
        const key = entry.profile ?? "";
        byProfile.set(key, [...(byProfile.get(key) ?? []), entry]);
      }
      for (const [profile, group] of byProfile) {
        await reopenUrls(
          group.map((entry) => entry.url),
          profile || undefined,
        );
      }
      await removeClosedTabs(entries.map((entry) => entry.id));
      await showHUD(`Reopened ${entries.length} tab${entries.length === 1 ? "" : "s"}`);
    } catch (error) {
      await showHUD(`❌ ${error instanceof Error ? error.message : "Could not reopen tabs"}`);
    }
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search recently closed tabs">
      <List.EmptyView
        title="Nothing to restore"
        description="Tabs closed with Chrome Actions show up here."
        icon={Icon.ArrowCounterClockwise}
      />
      {batches.map((batch) => (
        <List.Section
          key={batch[0].batchId}
          title={`${batch[0].reason} · ${ago(batch[0].closedAt)}`}
          subtitle={`${batch.length} tab${batch.length === 1 ? "" : "s"}`}
        >
          {batch.map((entry) => (
            <List.Item
              key={entry.id}
              title={entry.title || entry.url}
              subtitle={hostnameOf(entry.url)}
              keywords={[entry.url]}
              icon={getFavicon(entry.url, { fallback: Icon.Globe })}
              accessories={[{ tag: { value: entry.reason, color: Color.SecondaryText } }]}
              actions={
                <ActionPanel>
                  <Action title="Reopen Tab" icon={Icon.ArrowCounterClockwise} onAction={() => reopen([entry])} />
                  {batch.length > 1 && (
                    <Action
                      title={`Reopen All ${batch.length} in This Group`}
                      icon={Icon.ArrowCounterClockwise}
                      shortcut={{ modifiers: ["cmd"], key: "return" }}
                      onAction={() => reopen(batch)}
                    />
                  )}
                  <Action.CopyToClipboard
                    title="Copy URL"
                    content={entry.url}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action.CopyToClipboard
                    title="Copy URL as Markdown"
                    content={formatMarkdownLink(entry.title, entry.url)}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action
                    title="Remove from List"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={async () => {
                      await removeClosedTabs([entry.id]);
                      revalidate();
                    }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
