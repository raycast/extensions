import { Action, ActionPanel, getPreferenceValues, Icon, List, openExtensionPreferences, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { codexChats, visibleChats } from "./adapters/codex";
import { formatLinks } from "./format";
import type { Link } from "./link";

type PickerProps = { navigationTitle?: string; onChoose?: (link: Link) => void };

export default function CodexChatPicker({ navigationTitle, onChoose }: PickerProps) {
  const settings = getPreferenceValues<Preferences>();
  const [query, setQuery] = useState("");
  const {
    data: chats,
    isLoading,
    error,
    revalidate,
  } = usePromise(codexChats, [], {
    // The inline error keeps the local index path out of the default failure report.
    onError: () => undefined,
  });

  return (
    <List
      navigationTitle={navigationTitle}
      isLoading={isLoading}
      filtering
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Find a local Codex chat by title"
    >
      {!isLoading && (
        <List.EmptyView
          icon={error ? Icon.ExclamationMark : Icon.Message}
          title={error ? "Could Not Read Codex’s Local Title Index" : "No Matching Local Chat"}
          description={
            error
              ? "Check access to ~/.codex/session_index.jsonl and try again."
              : "Only chats in ~/.codex/session_index.jsonl appear here. For a web chat, use Copy Link in the browser."
          }
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
            </ActionPanel>
          }
        />
      )}
      {visibleChats(chats ?? [], query).map(({ link, updatedAt }) => {
        let markdown: string | undefined;
        try {
          markdown = formatLinks([link], "markdown", settings);
        } catch {
          // A bad custom template should not prevent copying the raw link.
        }
        return (
          <List.Item
            key={link.url}
            title={link.title}
            icon={Icon.Message}
            accessories={updatedAt ? [{ date: updatedAt, tooltip: updatedAt.toLocaleString() }] : []}
            actions={
              onChoose ? (
                <ActionPanel>
                  <Action title="Choose Chat" icon={Icon.Message} onAction={() => onChoose(link)} />
                </ActionPanel>
              ) : (
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy Link" content={link.url} />
                  {markdown ? (
                    <Action.CopyToClipboard
                      title="Copy Markdown Link"
                      content={markdown}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  ) : (
                    <Action title="Fix App Item Template" icon={Icon.Gear} onAction={openExtensionPreferences} />
                  )}
                  <Action.Open title="Open Chat in Codex" target={link.url} />
                </ActionPanel>
              )
            }
          />
        );
      })}
    </List>
  );
}
