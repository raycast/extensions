import { useMemo, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  type LaunchProps,
  Toast,
  confirmAlert,
  showToast,
} from "@raycast/api";
import { ExtensionActionSection } from "./components/CommonActions";
import { ThreadReaderView } from "./components/ThreadReaderView";
import { clearRecentThreads, readRecentThreads } from "./lib/cache";
import { formatRelativeAge, truncateText } from "./lib/markdown";
import type { RecentThreadEntry } from "./lib/types";
import { FORUM_BASE, parseThreadRefInput } from "./lib/urls";

export default function InspectThreadCommand(props: LaunchProps<{ arguments: Arguments.InspectThread }>) {
  const initialArg = props.arguments?.thread?.trim();

  if (initialArg) {
    const parsed = parseThreadRefInput(initialArg);
    return (
      <ThreadReaderView threadRef={initialArg} initialPage={parsed?.page} focusPostId={parsed?.postId} isRoot={true} />
    );
  }

  return <InspectThreadLauncher fallbackText={props.fallbackText ?? ""} />;
}

function InspectThreadLauncher({ fallbackText }: { fallbackText: string }) {
  const [searchText, setSearchText] = useState(fallbackText);
  const [historyEpoch, setHistoryEpoch] = useState(0);

  const parsedInput = useMemo(() => parseThreadRefInput(searchText), [searchText]);

  const recentThreads = useMemo<RecentThreadEntry[]>(() => {
    void historyEpoch;
    const all = readRecentThreads();
    const q = searchText.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        String(item.thread_id).includes(q) ||
        (item.forum?.toLowerCase().includes(q) ?? false) ||
        (item.prefix?.toLowerCase().includes(q) ?? false),
    );
  }, [searchText, historyEpoch]);

  async function handleClearHistory() {
    const confirmed = await confirmAlert({
      title: "Clear Recent Thread History?",
      message: "Remove all recently inspected public Mipped threads from local history?",
      primaryAction: {
        title: "Clear History",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    clearRecentThreads();
    setHistoryEpoch((e) => e + 1);
    await showToast({
      style: Toast.Style.Success,
      title: "Recent History Cleared",
    });
  }

  const directTitle = parsedInput
    ? parsedInput.threadId
      ? parsedInput.page
        ? `Inspect Thread #${parsedInput.threadId} (Page ${parsedInput.page})`
        : `Inspect Thread #${parsedInput.threadId}`
      : parsedInput.postId
        ? `Inspect Post #${parsedInput.postId}`
        : "Inspect Mipped Thread"
    : "";

  const directUrl = parsedInput?.rawUrl || parsedInput?.canonicalUrl || FORUM_BASE;
  const hasContent = Boolean(parsedInput) || recentThreads.length > 0;

  return (
    <List
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Paste Mipped thread URL (/page-N or ?page=N), post URL, slug, or numeric ID..."
    >
      {!hasContent ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Inspect Any Mipped Thread"
          description="Paste a Mipped thread URL (including /page-N or ?page=N), post URL, slug, or numeric thread ID to open the paginated Thread Reader."
          actions={
            <ActionPanel>
              <ExtensionActionSection promoteCookies={true} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {parsedInput && (
            <List.Section title="Direct Lookup" subtitle="Press Enter to open in Thread Reader">
              <List.Item
                key="inspect-direct-0"
                icon={{ source: Icon.MagnifyingGlass, tintColor: Color.Orange }}
                title={directTitle}
                subtitle={searchText.trim()}
                accessories={[
                  ...(parsedInput.page ? [{ tag: { value: `Page ${parsedInput.page}`, color: Color.Blue } }] : []),
                  ...(parsedInput.postId
                    ? [{ tag: { value: `Post #${parsedInput.postId}`, color: Color.Green } }]
                    : []),
                  ...(parsedInput.threadId && !parsedInput.page && !parsedInput.postId
                    ? [{ tag: { value: "Thread ID", color: Color.Blue } }]
                    : []),
                ]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Thread">
                      <Action.Push
                        title="Open in Thread Reader"
                        icon={Icon.Book}
                        target={
                          <ThreadReaderView
                            threadRef={searchText.trim()}
                            initialPage={parsedInput.page}
                            focusPostId={parsedInput.postId}
                          />
                        }
                      />
                      <Action.OpenInBrowser title="Open in Browser" url={directUrl} />
                      <Action.CopyToClipboard
                        title="Copy URL"
                        content={directUrl}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
                    <ExtensionActionSection />
                  </ActionPanel>
                }
              />
            </List.Section>
          )}
          {recentThreads.length > 0 && (
            <List.Section title="Recently Inspected" subtitle={`${recentThreads.length} threads`}>
              {recentThreads.map((entry, idx) => {
                const fullTitle = entry.prefix ? `[${entry.prefix}] ${entry.title}` : entry.title;
                return (
                  <List.Item
                    key={`recent-${entry.thread_id}-${idx}`}
                    icon={Icon.Clock}
                    title={truncateText(fullTitle, 80).text}
                    subtitle={entry.forum}
                    accessories={[{ text: formatRelativeAge(entry.inspected_at) }]}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Thread">
                          <Action.Push
                            title="Open in Thread Reader"
                            icon={Icon.Book}
                            target={<ThreadReaderView threadRef={entry.url} titleHint={entry.title} />}
                          />
                          <Action.OpenInBrowser title="Open in Browser" url={entry.url} />
                          <Action.CopyToClipboard
                            title="Copy Thread URL"
                            content={entry.url}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                        </ActionPanel.Section>
                        <ExtensionActionSection />
                        <ActionPanel.Section title="History">
                          <Action
                            title="Clear Recent History"
                            icon={Icon.Trash}
                            style={Action.Style.Destructive}
                            onAction={() => void handleClearHistory()}
                          />
                        </ActionPanel.Section>
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          )}
        </>
      )}
    </List>
  );
}
