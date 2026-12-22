import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { win32 } from "node:path";
import { useRef, useState } from "react";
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
  const [details, setDetails] = useState(false);
  const abortable = useRef<AbortController | null>(null);
  const {
    data: items = [],
    isLoading: loading,
    error: failed,
    revalidate,
  } = usePromise(() => listRecycleBin(abortable.current?.signal), [], {
    abortable,
    failureToastOptions: { title: "Could Not Load Recycle Bin" },
  });

  const commonActions = (
    <ActionPanel.Section>
      <Action
        title="Refresh Recycle Bin"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
      <Action
        title="Open Recycle Bin in File Explorer"
        icon={Icon.HardDrive}
        shortcut={Keyboard.Shortcut.Common.Open}
        onAction={openInExplorer}
      />
    </ActionPanel.Section>
  );

  return (
    <List
      searchBarPlaceholder="Search by name or original path…"
      isLoading={loading}
      isShowingDetail={details && items.length > 0}
    >
      <List.EmptyView
        icon={failed ? Icon.ExclamationMark : items.length ? Icon.MagnifyingGlass : Icon.Trash}
        title={
          loading
            ? "Loading Recycle Bin…"
            : failed
              ? "Could Not Load Recycle Bin"
              : items.length
                ? "No Matching Items"
                : "Recycle Bin Is Empty"
        }
        description={failed ? "Refresh the list or open the Recycle Bin in File Explorer." : undefined}
        actions={<ActionPanel>{commonActions}</ActionPanel>}
      />
      <List.Section title="Recently Deleted" subtitle={String(items.length)}>
        {items.map((item) => {
          const path = item.directory ? win32.join(item.directory, item.name) : undefined;
          const size = formatSize(item.size);
          const deleted = item.deletedAt === null ? "Unknown" : dateFormat.format(item.deletedAt);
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
                      { text: size, tooltip: "Size" },
                      { text: deleted, tooltip: "Date Deleted" },
                    ]
              }
              detail={
                details ? (
                  <List.Item.Detail
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.Label title="Name" text={item.name} />
                        <List.Item.Detail.Metadata.Label title="Original Location" text={item.directory || "Unknown"} />
                        <List.Item.Detail.Metadata.Separator />
                        <List.Item.Detail.Metadata.Label
                          title="Type"
                          text={item.type || (item.isFolder ? "Folder" : "File")}
                        />
                        <List.Item.Detail.Metadata.Label title="Size" text={size} />
                        <List.Item.Detail.Metadata.Label title="Date Deleted" text={deleted} />
                      </List.Item.Detail.Metadata>
                    }
                  />
                ) : undefined
              }
              actions={
                <ActionPanel>
                  <Action
                    title={details ? "Hide Details" : "Show Details"}
                    icon={Icon.Sidebar}
                    onAction={() => setDetails(!details)}
                  />
                  {path && (
                    <Action.CopyToClipboard
                      title="Copy Original Path"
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
