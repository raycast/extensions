import { Action, ActionPanel, Icon, Keyboard, List, open, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { useState } from "react";
import { download, InboxItem, request } from "./api";
import { WEB_URL } from "./actions";
import AddTaskAction from "./components/AddTaskAction";
import TaskItem from "./components/TaskItem";
import { containerPath, containersById, dayLabel, loadContainers, loadInbox, openContainers } from "./data";

export default function Command() {
  const { data, isLoading, revalidate, error } = useCachedPromise(loadInbox);
  const { data: containers } = useCachedPromise(loadContainers);
  const map = containersById(containers);
  const empty = !data || (data.captures.length === 0 && data.todos.length === 0);

  async function act(item: InboxItem, title: string, done: string, path: string, body: unknown = undefined) {
    const toast = await showToast({ style: Toast.Style.Animated, title });
    try {
      await request("POST", `/inbox/${encodeURIComponent(item.id)}${path}`, { body });
      toast.style = Toast.Style.Success;
      toast.title = done;
      revalidate();
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't do that";
      toast.message = e instanceof Error ? e.message : String(e);
    }
  }

  const [search, setSearch] = useState("");
  const filtering = search.trim().length > 0;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter the inbox" filtering onSearchTextChange={setSearch}>
      {error && empty ? (
        <List.EmptyView icon={Icon.Warning} title="Couldn't load the inbox" description={error.message} />
      ) : (
        <List.EmptyView
          icon={filtering && !empty ? Icon.MagnifyingGlass : Icon.Tray}
          title={filtering && !empty ? "Nothing matches" : "The inbox is empty"}
          description={filtering && !empty ? undefined : "Use Add to Inbox to capture something"}
          actions={
            <ActionPanel>
              <AddTaskAction />
            </ActionPanel>
          }
        />
      )}
      <List.Section
        title="Captured"
        subtitle={data?.captures.length && !filtering ? String(data.captures.length) : undefined}
      >
        {(data?.captures ?? []).map((item) => (
          <List.Item
            key={item.id}
            title={captureTitle(item)}
            subtitle={item.kind === "url" && item.title ? (item.url ?? undefined) : undefined}
            icon={captureIcon(item)}
            accessories={[
              ...(item.pending ? [{ tag: "Uploading", tooltip: "Still uploading from another device" }] : []),
              ...(item.whenDate ? [{ text: dayLabel(item.whenDate), tooltip: "Date" }] : []),
              { date: new Date(item.capturedAt), tooltip: "Captured" },
            ]}
            actions={
              <ActionPanel title={captureTitle(item)}>
                <ActionPanel.Section>
                  <Action.OpenInBrowser
                    title="Open Capture"
                    icon={Icon.AppWindow}
                    url={`${WEB_URL}/inbox/c/${encodeURIComponent(item.id)}`}
                  />
                  <ActionPanel.Submenu
                    title="File in Project"
                    icon={Icon.Folder}
                    shortcut={{ macOS: { modifiers: ["cmd"], key: "m" }, Windows: { modifiers: ["ctrl"], key: "m" } }}
                  >
                    {openContainers(containers).map((c) => (
                      <Action
                        key={c.id}
                        title={containerPath(c.id, map) ?? c.name}
                        icon={{
                          source: c.kind === "area" ? Icon.Box : Icon.Circle,
                          tintColor: c.colorHex ?? undefined,
                        }}
                        onAction={() => act(item, "Filing…", `Filed in ${c.name}`, "/move", { parentId: c.id })}
                      />
                    ))}
                  </ActionPanel.Submenu>
                  <Action
                    title="Move to Anytime"
                    icon={Icon.Layers}
                    onAction={() => act(item, "Moving…", "Moved to Anytime", "/move", { parentId: null })}
                  />
                  <Action
                    title="Move to Someday"
                    icon={Icon.Moon}
                    onAction={() => act(item, "Moving…", "Moved to Someday", "/someday")}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  {holdsFile(item) && !item.pending ? (
                    <Action
                      title={item.kind === "voice" ? "Play Voice Note" : "Open File"}
                      icon={item.kind === "voice" ? Icon.Play : Icon.Document}
                      shortcut={Keyboard.Shortcut.Common.Open}
                      onAction={() => openFile(item)}
                    />
                  ) : null}
                  {item.url ? (
                    <Action.OpenInBrowser title="Open Link" url={item.url} shortcut={Keyboard.Shortcut.Common.Open} />
                  ) : null}
                  <Action.CopyToClipboard title="Copy" content={item.url ?? item.text ?? ""} />
                  <Action
                    title="Archive"
                    icon={Icon.Tray}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => act(item, "Archiving…", "Archived", "/archive")}
                  />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="To Sort" subtitle={data?.todos.length && !filtering ? String(data.todos.length) : undefined}>
        {(data?.todos ?? []).map((row) => (
          <TaskItem key={row.key} row={row} containers={map} onChange={revalidate} />
        ))}
      </List.Section>
    </List>
  );
}

function captureTitle(item: InboxItem): string {
  const fallback = item.kind === "voice" ? "Voice note" : item.kind === "image" ? "Picture" : "Untitled";
  const text = item.title || item.text || item.url || fallback;
  return text.split("\n")[0].slice(0, 200);
}

function captureIcon(item: InboxItem): Icon {
  switch (item.kind) {
    case "url":
      return Icon.Link;
    case "note":
      return Icon.Document;
    case "voice":
      return Icon.Microphone;
    case "image":
      return Icon.Image;
    case "file":
      return Icon.Paperclip;
    default:
      return Icon.Text;
  }
}

function holdsFile(item: InboxItem): boolean {
  return item.kind === "voice" || item.kind === "file" || item.kind === "image";
}

const EXTENSIONS: Record<string, string> = {
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
  "application/pdf": "pdf",
};

/** Downloads a capture's file to a temporary folder and opens it. */
async function openFile(item: InboxItem) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Downloading…" });
  try {
    const bytes = await download(`/inbox/${encodeURIComponent(item.id)}/file`);
    const named = item.title && /\.[a-z0-9]{1,5}$/i.test(item.title) ? item.title : undefined;
    const extension = (item.mime && EXTENSIONS[item.mime]) || item.mime?.split("/")[1] || "bin";
    const name = (
      named ?? `${item.kind === "voice" ? "Voice note" : "File"} ${item.id.slice(0, 8)}.${extension}`
    ).replace(/[/\\:]/g, "-");
    const path = join(tmpdir(), name);
    await writeFile(path, bytes);
    await toast.hide();
    await open(path);
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't open the file";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}
