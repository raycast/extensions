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
  getPreferenceValues,
  showToast,
} from "@raycast/api";
import { RuTrackerCommonSection, handleDownloadTorrentAction } from "./components/CommonActions";
import { FileListView } from "./components/FileListView";
import { TopicDetailView } from "./components/TopicDetailView";
import { clearRecentTopics, readRecentTopics } from "./lib/cache";
import { formatRelativeAge, modShortcut } from "./lib/format";
import type { ExtensionPreferences, RecentTopicEntry } from "./lib/types";
import { DEFAULT_SITE_ORIGIN, buildTopicUrl, normalizeSiteOrigin, tryParseTopicInput } from "./lib/urls";

function getSafeSiteOrigin(): string {
  try {
    const prefs = getPreferenceValues<ExtensionPreferences>();
    return normalizeSiteOrigin(prefs.siteOrigin);
  } catch {
    return DEFAULT_SITE_ORIGIN;
  }
}

export default function InspectTopicCommand(props: LaunchProps<{ arguments: Arguments.InspectTopic }>) {
  const initialArg = props.arguments?.topic?.trim();

  // When launched directly with a topic argument, render TopicDetailView as root (without navigationTitle).
  if (initialArg) {
    return <TopicDetailView topicRef={initialArg} isRoot={true} />;
  }

  return <InspectTopicLauncher fallbackText={props.fallbackText ?? ""} />;
}

function InspectTopicLauncher({ fallbackText }: { fallbackText: string }) {
  const [searchText, setSearchText] = useState(fallbackText);
  const [historyEpoch, setHistoryEpoch] = useState(0);

  const siteOrigin = getSafeSiteOrigin();
  const parsedInput = useMemo(() => tryParseTopicInput(searchText), [searchText]);

  const recentTopics = useMemo<RecentTopicEntry[]>(() => {
    void historyEpoch;
    const all = readRecentTopics();
    const q = searchText.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        String(item.topic_id).includes(q) ||
        (item.forum_name?.toLowerCase().includes(q) ?? false),
    );
  }, [searchText, historyEpoch]);

  async function handleClearHistory() {
    const confirmed = await confirmAlert({
      title: "Clear Recent Topic History?",
      message: "Remove all recently inspected RuTracker topics from local history?",
      primaryAction: {
        title: "Clear History",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    clearRecentTopics();
    setHistoryEpoch((e) => e + 1);
    await showToast({
      style: Toast.Style.Success,
      title: "Recent History Cleared",
    });
  }

  const directLookupTitle = parsedInput
    ? parsedInput.topic_id
      ? `Inspect Topic #${parsedInput.topic_id}`
      : parsedInput.info_hash
        ? `Resolve Infohash ${parsedInput.info_hash.slice(0, 12)}…`
        : `Inspect Post #${parsedInput.post_id}`
    : "";

  const directLookupUrl = parsedInput?.topic_id
    ? buildTopicUrl(parsedInput.topic_id, { siteOrigin })
    : parsedInput?.post_id
      ? buildTopicUrl(0, { postId: parsedInput.post_id, siteOrigin })
      : undefined;

  const hasContent = Boolean(parsedInput) || recentTopics.length > 0;

  return (
    <List
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Paste RuTracker topic URL, numeric ID, 40-hex infohash, or magnet link..."
    >
      {!hasContent ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Inspect Any RuTracker Topic"
          description="Paste a RuTracker topic URL (viewtopic.php?t=...), numeric topic ID, 40-character infohash, or magnet link. Supports live pages plus automatic api.rutracker.cc metadata fallback."
          actions={
            <ActionPanel>
              <RuTrackerCommonSection promoteCookies={true} />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {parsedInput && (
            <List.Section title="Direct Lookup" subtitle="Press Enter to inspect">
              <List.Item
                icon={{ source: Icon.MagnifyingGlass, tintColor: Color.Blue }}
                title={directLookupTitle}
                subtitle={searchText.trim()}
                accessories={[
                  {
                    tag: {
                      value: parsedInput.info_hash ? "Infohash" : parsedInput.topic_id ? "Topic ID" : "Post ID",
                      color: Color.Blue,
                    },
                  },
                ]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Topic">
                      <Action.Push
                        title="Inspect Topic"
                        icon={Icon.Eye}
                        target={<TopicDetailView topicRef={searchText.trim()} />}
                      />
                      {parsedInput.topic_id && directLookupUrl && (
                        <Action.Push
                          title="View File List"
                          icon={Icon.List}
                          target={
                            <FileListView
                              topicId={parsedInput.topic_id}
                              topicTitle={`Topic #${parsedInput.topic_id}`}
                              topicUrl={directLookupUrl}
                            />
                          }
                        />
                      )}
                      {directLookupUrl && (
                        <Action.OpenInBrowser
                          title="Open Topic in Browser"
                          url={directLookupUrl}
                          shortcut={parsedInput.topic_id ? Keyboard.Shortcut.Common.Open : undefined}
                        />
                      )}
                      {parsedInput.topic_id && (
                        <Action
                          title="Download Torrent File"
                          icon={Icon.Download}
                          shortcut={modShortcut(["shift"], "d")}
                          onAction={() => void handleDownloadTorrentAction(parsedInput.topic_id!)}
                        />
                      )}
                    </ActionPanel.Section>
                    <RuTrackerCommonSection />
                  </ActionPanel>
                }
              />
            </List.Section>
          )}
          {recentTopics.length > 0 && (
            <List.Section title="Recently Inspected" subtitle={`${recentTopics.length} topics`}>
              {recentTopics.map((entry) => {
                const url = buildTopicUrl(entry.topic_id, { siteOrigin });
                return (
                  <List.Item
                    key={entry.topic_id}
                    icon={Icon.Clock}
                    title={entry.title}
                    subtitle={entry.forum_name}
                    accessories={[
                      ...(entry.size_human ? [{ tag: { value: entry.size_human, color: Color.SecondaryText } }] : []),
                      { text: formatRelativeAge(entry.inspected_at) },
                    ]}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Topic">
                          <Action.Push
                            title="Inspect Topic"
                            icon={Icon.Eye}
                            target={<TopicDetailView topicRef={entry.topic_id} titleHint={entry.title} />}
                          />
                          <Action.Push
                            title="View File List"
                            icon={Icon.List}
                            target={<FileListView topicId={entry.topic_id} topicTitle={entry.title} topicUrl={url} />}
                          />
                          <Action.OpenInBrowser
                            title="Open Topic in Browser"
                            url={url}
                            shortcut={Keyboard.Shortcut.Common.Open}
                          />
                          <Action
                            title="Download Torrent File"
                            icon={Icon.Download}
                            shortcut={modShortcut(["shift"], "d")}
                            onAction={() => void handleDownloadTorrentAction(entry.topic_id)}
                          />
                          <Action.CopyToClipboard
                            title="Copy Topic URL"
                            content={url}
                            shortcut={Keyboard.Shortcut.Common.Copy}
                          />
                        </ActionPanel.Section>
                        <RuTrackerCommonSection />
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
