import { existsSync } from "node:fs";
import { useState } from "react";
import { Action, ActionPanel, Alert, confirmAlert, getApplications, Icon, Keyboard, List, trash } from "@raycast/api";
import { executeSQL, showFailureToast, usePromise } from "@raycast/utils";
import { dayTitle, type Dictation, historyPath, historyQuery, length, removeEntry } from "./history";

const website = "https://bidlo.ai/dictate";

export default function Command() {
  return existsSync(historyPath) ? <History /> : <NoHistory />;
}

function History() {
  const [search, setSearch] = useState("");
  const { data, error, isLoading, revalidate } = usePromise(
    (text: string) => executeSQL<Dictation>(historyPath, historyQuery(text)),
    [search],
    { onError: () => {} }, // Shown in the list instead of a toast.
  );

  const days = new Map<string, Dictation[]>();
  for (const entry of data ?? []) {
    const day = dayTitle(entry.timestamp);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!error && days.size > 0}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Search what you said…"
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn’t read Dictate’s history"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action.OpenInBrowser title="Get the Latest Dictate" url={website} />
            </ActionPanel>
          }
        />
      ) : isLoading ? null : (
        <List.EmptyView
          icon={Icon.Microphone}
          title={search ? "No results" : "Nothing said yet"}
          description={search ? `Nothing matches “${search}”` : "What you say with Dictate will appear here"}
        />
      )}
      {!error &&
        [...days].map(([day, entries]) => (
          <List.Section key={day} title={day}>
            {entries.map((entry) => (
              <Entry key={entry.id} entry={entry} onRemove={revalidate} />
            ))}
          </List.Section>
        ))}
    </List>
  );
}

async function remove(entry: Dictation, onRemove: () => void) {
  const sure = await confirmAlert({
    icon: Icon.Trash,
    title: "Remove from history?",
    message: "Dictate forgets these words for good. Their recording goes to the Trash.",
    primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    rememberUserChoice: true,
  });
  if (!sure) return;
  try {
    await removeEntry(entry.id, trash);
    onRemove();
  } catch (error) {
    await showFailureToast(error, { title: "Couldn’t remove that" });
  }
}

function Entry({ entry, onRemove }: { entry: Dictation; onRemove: () => void }) {
  const text = entry.said.trim();
  return (
    <List.Item
      id={String(entry.id)}
      title={text.slice(0, 300).replace(/\s+/g, " ")}
      detail={
        <List.Item.Detail
          // As written: what was said is not Markdown.
          markdown={text.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, "\\$&").replace(/\n/g, "  \n")}
          metadata={
            <List.Item.Detail.Metadata>
              {entry.word_count !== null && (
                <List.Item.Detail.Metadata.Label title="Words" text={entry.word_count.toLocaleString()} />
              )}
              {entry.duration_ms !== null && (
                <List.Item.Detail.Metadata.Label title="Length" text={length(entry.duration_ms)} />
              )}
              <List.Item.Detail.Metadata.Label
                title="Said"
                text={new Date(entry.timestamp * 1000).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              />
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          <Action.Paste content={text} />
          <Action.CopyToClipboard content={text} />
          <ActionPanel.Section>
            <Action
              title="Remove from History"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={() => remove(entry, onRemove)}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

/** No history file: Dictate is not here, or has not been used. */
function NoHistory() {
  const {
    data: dictate,
    error,
    isLoading,
    revalidate,
  } = usePromise(
    async () => (await getApplications()).find((app) => app.bundleId === "ai.bidlo.dictate" || app.name === "Dictate"),
    [],
    { onError: () => {} }, // Shown in the list instead of a toast.
  );
  if (isLoading) return <List isLoading />;
  if (error) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn’t look for Dictate"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action.OpenInBrowser title="Get Dictate" url={website} />
            </ActionPanel>
          }
        />
      </List>
    );
  }
  return (
    <List searchBarPlaceholder="Search what you said…">
      <List.EmptyView
        icon={dictate ? Icon.Microphone : Icon.Download}
        title={dictate ? "Nothing said yet" : "Download Dictate"}
        description={
          dictate
            ? "Say something with Dictate and it shows up here, ready to paste"
            : "Dictate types what you say, in any app. Press Enter to get it."
        }
        actions={
          <ActionPanel>
            {dictate ? (
              <Action.Open title="Open Dictate" target={dictate.path} icon={Icon.Microphone} />
            ) : (
              <Action.OpenInBrowser title="Download Dictate" url={website} icon={Icon.Download} />
            )}
          </ActionPanel>
        }
      />
    </List>
  );
}
