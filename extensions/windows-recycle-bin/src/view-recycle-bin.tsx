import { labels } from "./labels";
import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { win32 } from "node:path";
import { useEffect, useState } from "react";
import openInExplorer from "./open-recycle-bin";
import { formatSize, listRecycleBin, type RecycledItem } from "./recycle-bin";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", hour12: false });

function itemIcon(item: RecycledItem) {
  if (item.isFolder) return { source: Icon.Folder, tintColor: Color.Yellow };
  const ext = win32.extname(item.name).toLowerCase();
  if (/^\.(png|jpe?g|webp|gif|bmp|svg|heic)$/.test(ext)) return { source: Icon.Image, tintColor: Color.Purple };
  if (/^\.(zip|7z|rar|tar|gz)$/.test(ext)) return { source: Icon.Box, tintColor: Color.Orange };
  if (/^\.(mp4|mov|mkv|avi|webm)$/.test(ext)) return { source: Icon.Video, tintColor: Color.Red };
  if (/^\.(mp3|wav|flac|m4a)$/.test(ext)) return { source: Icon.Music, tintColor: Color.Magenta };
  return { source: Icon.Document, tintColor: Color.Blue };
}

export default function ViewRecycleBin() {
  const [items, setItems] = useState<RecycledItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [details, setDetails] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setFailed(false);
    listRecycleBin(signal)
      .then((rows) => {
        if (!signal.aborted) setItems(rows);
      })
      .catch(() => {
        if (signal.aborted) return;
        setItems([]);
        setFailed(true);
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  const commonActions = (
    <ActionPanel.Section>
      <Action
        title={labels.refresh}
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={() => setRevision((n) => n + 1)}
      />
      <Action
        title={labels.open}
        icon={Icon.HardDrive}
        shortcut={Keyboard.Shortcut.Common.Open}
        onAction={openInExplorer}
      />
    </ActionPanel.Section>
  );

  return (
    <List
      navigationTitle={labels.bin}
      searchBarPlaceholder={labels.search}
      isLoading={loading}
      isShowingDetail={details && items.length > 0}
    >
      <List.EmptyView
        icon={failed ? Icon.ExclamationMark : items.length ? Icon.MagnifyingGlass : Icon.Trash}
        title={loading ? labels.loading : failed ? labels.failed : items.length ? labels.noMatch : labels.empty}
        description={failed ? labels.retry : undefined}
        actions={<ActionPanel>{commonActions}</ActionPanel>}
      />
      <List.Section title={labels.recent} subtitle={labels.count(items.length)}>
        {items.map((item) => {
          const path = item.directory ? win32.join(item.directory, item.name) : undefined;
          const size = formatSize(item.size);
          const deleted = item.deletedAt === null ? labels.unknown : dateFormat.format(item.deletedAt);
          return (
            <List.Item
              key={item.id}
              id={item.id}
              title={item.name}
              subtitle={details ? undefined : { value: item.directory, tooltip: path }}
              keywords={path ? [path] : []}
              icon={itemIcon(item)}
              accessories={
                details
                  ? []
                  : [
                      { text: size, tooltip: labels.size },
                      { text: deleted, tooltip: labels.deleted },
                    ]
              }
              detail={
                details ? (
                  <List.Item.Detail
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.Label title={labels.name} text={item.name} />
                        <List.Item.Detail.Metadata.Label
                          title={labels.location}
                          text={item.directory || labels.unknown}
                        />
                        <List.Item.Detail.Metadata.Separator />
                        <List.Item.Detail.Metadata.Label
                          title={labels.type}
                          text={item.type || (item.isFolder ? labels.folder : labels.file)}
                        />
                        <List.Item.Detail.Metadata.Label title={labels.size} text={size} />
                        <List.Item.Detail.Metadata.Label title={labels.deleted} text={deleted} />
                      </List.Item.Detail.Metadata>
                    }
                  />
                ) : undefined
              }
              actions={
                <ActionPanel>
                  <Action
                    title={details ? labels.hide : labels.show}
                    icon={Icon.Sidebar}
                    onAction={() => setDetails(!details)}
                  />
                  {path && (
                    <Action.CopyToClipboard
                      title={labels.copy}
                      content={path}
                      shortcut={Keyboard.Shortcut.Common.CopyPath}
                    />
                  )}
                  {commonActions}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
