import { Action, ActionPanel, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { useState } from "react";
import { useSelectionDetail } from "./hooks/use-selection-detail";
import { exportMarkdown, exportName, getTurns, searchSessions, type Turn } from "./lib/history";
import { escapeMarkdown, saveMarkdownToDownloads } from "./lib/markdown";
import { AccessKeyError, accessKeyTitle, ServerDownError } from "./lib/osaurus";
import { openInOsaurus, OSAURUS_CHATS_SINCE, OSAURUS_CHATS_URL } from "./lib/server-toast";
import { ServerDownEmptyView } from "./components/server-down";

export default function Command() {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [showDetail, setShowDetail] = useCachedState<boolean>("show-detail-history", true);
  const { data: sessions, isLoading, error, revalidate } = usePromise(searchSessions, [query]);
  const {
    value: turns,
    error: turnsError,
    isLoading: isLoadingTurns,
    revalidate: reloadTurns,
  } = useSelectionDetail(selected, getTurns);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!!sessions?.length && showDetail}
      filtering={false}
      throttle
      onSearchTextChange={setQuery}
      onSelectionChange={setSelected}
      searchBarPlaceholder="Search chats…"
    >
      {error instanceof ServerDownError ? (
        // History comes from the Osaurus server, so it needs Osaurus running.
        <ServerDownEmptyView onReady={revalidate} />
      ) : error ? (
        <List.EmptyView
          icon={error instanceof AccessKeyError ? Icon.Key : Icon.Warning}
          title={error instanceof AccessKeyError ? accessKeyTitle(error) : "Couldn't read your Osaurus history"}
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Message}
          title={query ? "No matching chats" : "No chats yet"}
          description={query ? "Try a different word." : "Chats you have in Osaurus show up here."}
        />
      )}
      {sessions?.map((s) => (
        <List.Item
          key={s.id}
          id={s.id}
          title={s.title}
          icon={s.pinned ? Icon.Tack : Icon.Message}
          accessories={[{ date: new Date(s.updated_at) }]}
          detail={
            <List.Item.Detail
              isLoading={selected === s.id && isLoadingTurns}
              markdown={
                selected !== s.id
                  ? undefined
                  : turnsError
                    ? `Couldn't load this chat: ${turnsError.message}`
                    : turns && toMarkdown(turns)
              }
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label title="Model" text={s.selected_model ?? "—"} />
                  {selected === s.id && turns && (
                    <List.Item.Detail.Metadata.Label title="Messages" text={String(turns.length)} />
                  )}
                  <List.Item.Detail.Metadata.Label title="Started" text={new Date(s.created_at).toLocaleString()} />
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              {selected === s.id && turnsError && (
                // Osaurus may have restarted, or the chat was deleted there: reload both.
                <Action
                  title="Try Again"
                  icon={Icon.ArrowClockwise}
                  onAction={() => {
                    revalidate();
                    reloadTurns();
                  }}
                />
              )}
              {turns && (
                <>
                  <Action.CopyToClipboard title="Copy Conversation as Markdown" content={exportMarkdown(s, turns)} />
                  <Action
                    title="Export Conversation as Markdown"
                    icon={Icon.SaveDocument}
                    shortcut={Keyboard.Shortcut.Common.Save}
                    onAction={() => saveMarkdownToDownloads(exportName(s), exportMarkdown(s, turns), "conversation")}
                  />
                </>
              )}
              <Action
                title="Open All Chats in Osaurus"
                icon={Icon.AppWindow}
                shortcut={Keyboard.Shortcut.Common.Open}
                onAction={() => openInOsaurus(OSAURUS_CHATS_URL, OSAURUS_CHATS_SINCE)}
              />
              <Action
                title={showDetail ? "Hide Sidebar" : "Show Sidebar"}
                icon={Icon.AppWindowSidebarRight}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "d" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "d" },
                }}
                onAction={() => setShowDetail((v) => !v)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function toMarkdown(turns: Turn[]): string {
  return (
    turns
      .filter((t) => (t.role === "user" || t.role === "assistant") && t.content?.trim())
      // Your prompts show literally, as in Ask; the model's replies render as Markdown.
      .map(
        (t) =>
          `**${t.role === "user" ? "You" : "Assistant"}**\n\n${t.role === "user" ? escapeMarkdown(t.content ?? "") : t.content}`,
      )
      .join("\n\n---\n\n")
  );
}
