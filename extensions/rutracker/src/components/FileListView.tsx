import { useMemo, useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { formatCount, modShortcut } from "../lib/format";
import { getTopicFilelist } from "../lib/service";
import type { ExtensionPreferences } from "../lib/types";
import { useSessionVersion } from "../lib/use-session-version";
import { ErrorEmptyView, RuTrackerCommonSection, handleDownloadTorrentAction } from "./CommonActions";

interface FileListViewProps {
  topicId: number;
  topicTitle: string;
  topicUrl: string;
}

/** Pushed view displaying files inside a RuTracker torrent (`POST viewtorrent.php`) with directory filter. */
export function FileListView({ topicId, topicTitle, topicUrl }: FileListViewProps) {
  const abortable = useRef<AbortController | undefined>(undefined);
  const sessionVersion = useSessionVersion();
  const [selectedDir, setSelectedDir] = useState("all");

  const { data, error, isLoading, revalidate } = usePromise(
    async (tid: number, _sv: number) => {
      void _sv;
      const prefs = getPreferenceValues<ExtensionPreferences>();
      return getTopicFilelist(prefs, tid, abortable.current?.signal);
    },
    [topicId, sessionVersion],
    {
      abortable,
      failureToastOptions: { title: "Failed to Load File List" },
    },
  );

  const directories = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const file of data.files) {
      if (!seen.has(file.dir)) {
        seen.add(file.dir);
        list.push(file.dir);
      }
    }
    return list;
  }, [data]);

  const visibleFiles = useMemo(() => {
    if (!data) return [];
    if (selectedDir === "all") return data.files;
    return data.files.filter((f) => f.dir === selectedDir);
  }, [data, selectedDir]);

  const allPathsText = useMemo(() => {
    return visibleFiles.map((f) => `${f.path} (${f.size_human})`).join("\n");
  }, [visibleFiles]);

  const shortTitle = topicTitle.length > 42 ? `${topicTitle.slice(0, 41)}…` : topicTitle;

  return (
    <List
      isLoading={isLoading}
      filtering={true}
      navigationTitle={`Files · ${shortTitle}`}
      searchBarPlaceholder="Filter files by name or path..."
      searchBarAccessory={
        directories.length > 1 ? (
          <List.Dropdown tooltip="Filter by Folder" value={selectedDir} onChange={setSelectedDir}>
            <List.Dropdown.Item title={`All Folders (${directories.length})`} value="all" />
            <List.Dropdown.Section title="Folders">
              {directories.slice(0, 100).map((dir) => (
                <List.Dropdown.Item key={dir} title={dir} value={dir} />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
    >
      {error && !data ? (
        <ErrorEmptyView error={error} onRefresh={revalidate} />
      ) : !isLoading && visibleFiles.length === 0 ? (
        <List.EmptyView
          icon={Icon.Document}
          title="No Files Found"
          description="This topic has no listed torrent files or none matched the selected folder."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Topic in Browser" url={topicUrl} />
              <RuTrackerCommonSection onRefresh={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title="Torrent Contents"
          subtitle={
            data
              ? `${formatCount(visibleFiles.length)} of ${formatCount(data.total_files)} files · ${data.total_size_human}`
              : undefined
          }
        >
          {visibleFiles.map((file, idx) => (
            <List.Item
              key={`${file.path}:${idx}`}
              icon={Icon.Document}
              title={file.name}
              subtitle={file.dir !== "/" ? file.dir : undefined}
              keywords={[file.path, file.dir]}
              accessories={[{ tag: { value: file.size_human, color: Color.SecondaryText } }]}
              actions={
                <ActionPanel>
                  <ActionPanel.Section title="File">
                    <Action.CopyToClipboard title="Copy File Path" content={file.path} />
                    <Action.CopyToClipboard title="Copy File Name" content={file.name} />
                    <Action.CopyToClipboard
                      title="Copy All Listed Paths"
                      content={allPathsText}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section title="Torrent">
                    <Action
                      title="Download Torrent File"
                      icon={Icon.Download}
                      shortcut={modShortcut(["shift"], "d")}
                      onAction={() => void handleDownloadTorrentAction(topicId)}
                    />
                    <Action.OpenInBrowser
                      title="Open Topic in Browser"
                      url={topicUrl}
                      shortcut={Keyboard.Shortcut.Common.Open}
                    />
                  </ActionPanel.Section>
                  <RuTrackerCommonSection onRefresh={revalidate} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
