import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";

import { AddItemsForm } from "./components/add-items-form";
import { noteTitle, noteUrl, progress, safeMarkdown } from "./lib/core";
import { pinnu } from "./lib/pinnu";

export default function SearchNotes() {
  const [search, setSearch] = useState("");
  // Not useCachedPromise: note text should not be kept on disk.
  const { data, isLoading, error, revalidate } = usePromise(
    (query: string) => pinnu.notes({ search: query }),
    [search],
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={Boolean(data?.length)}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Search your Pinnu notes"
      throttle
    >
      {!isLoading &&
        (error ? (
          // A failed request or a cancelled sign-in must not look like an empty account.
          <List.EmptyView
            icon={Icon.ExclamationMark}
            title="Could Not Load Notes"
            description={error.message}
            actions={
              <ActionPanel>
                <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        ) : (
          <List.EmptyView icon={Icon.MagnifyingGlass} title="No Notes Found" />
        ))}
      {data?.map((note) => {
        const tasks = progress(note.body);
        return (
          <List.Item
            key={note.id}
            icon={note.pinned ? Icon.Pin : tasks.total ? Icon.CheckList : Icon.Document}
            title={noteTitle(note)}
            accessories={tasks.total ? [{ text: `${tasks.done}/${tasks.total}` }] : []}
            detail={
              <List.Item.Detail
                markdown={safeMarkdown(note.body)}
                metadata={
                  note.origin ? (
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label
                        title="Written by"
                        text={note.origin === "email" ? "Someone else (email)" : "Someone else (web page)"}
                      />
                    </List.Item.Detail.Metadata>
                  ) : undefined
                }
              />
            }
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open in Pinnu" url={noteUrl(note.id)} />
                <Action.Push
                  title="Add to Checklist"
                  icon={Icon.Plus}
                  shortcut={{
                    macOS: { modifiers: ["cmd"], key: "i" },
                    Windows: { modifiers: ["ctrl"], key: "i" },
                  }}
                  target={<AddItemsForm note={note} onAdded={revalidate} />}
                />
                <Action.CopyToClipboard title="Copy Content" content={note.body} />
                <Action.CopyToClipboard title="Copy Link" content={noteUrl(note.id)} />
                <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
