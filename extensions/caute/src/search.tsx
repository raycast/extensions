import { Action, ActionPanel, Icon, Keyboard, type LaunchProps, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { kindName, plain, type Result, search } from "./lib/library";
import { cardLink, inWords } from "./lib/say";
import { api } from "./lib/session";

const PAUSE_MS = 300;

export default function Search(props: LaunchProps) {
  const [typed, setTyped] = useState(props.fallbackText ?? "");
  const [query, setQuery] = useState(typed.trim());
  const [detail, setDetail] = useState(true);
  const abortable = useRef<AbortController>(null);

  // One search when the typing stops, not one a letter.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed.trim()), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const asked = query.length > 1;
  const { data, isLoading, error, revalidate } = useCachedPromise(
    (words: string) => search(api, words, abortable.current?.signal),
    [query],
    {
      abortable,
      execute: asked,
      keepPreviousData: true,
      failureToastOptions: { title: "Couldn't search Caute" },
    },
  );
  const failed = asked && !isLoading && error;
  // What an earlier search found is not an answer to one that failed.
  const results = asked && !failed ? (data ?? []) : [];

  return (
    <List
      isLoading={asked && isLoading}
      isShowingDetail={detail && results.length > 0}
      searchText={typed}
      onSearchTextChange={setTyped}
      filtering={false}
      searchBarPlaceholder="Search what you've saved, by its words or its meaning"
    >
      {failed ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't search Caute"
          description={inWords(error)}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={asked && !isLoading ? "Nothing found" : "Search Caute"}
          description={
            asked && !isLoading ? "Try other words, or describe what it was about." : "Type what you remember about it."
          }
        />
      )}
      {results.map((result) => (
        <Found key={result.item.id} result={result} detail={detail} toggle={() => setDetail(!detail)} />
      ))}
    </List>
  );
}

function Found({ result, detail, toggle }: { result: Result; detail: boolean; toggle: () => void }) {
  const { item, space, match, provenance } = result;
  const saved = new Date(item.captured_at);
  const link = cardLink(item.id);
  return (
    <List.Item
      title={item.title?.trim() || item.url || "Untitled"}
      subtitle={detail ? undefined : provenance.text}
      accessories={detail ? undefined : [{ tag: kindName(item.kind) }, { date: saved }]}
      detail={
        <List.Item.Detail
          markdown={plain(match.snippet)}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label title="Kind" text={kindName(item.kind)} />
              <List.Item.Detail.Metadata.Label title="From" text={provenance.text} />
              <List.Item.Detail.Metadata.Label
                title="Saved"
                text={saved.toLocaleDateString(undefined, { dateStyle: "medium" })}
              />
              <List.Item.Detail.Metadata.Label title="Space" text={space.name} />
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in Caute" url={link} />
          {item.url && /^https?:/i.test(item.url) && <Action.OpenInBrowser title="Open Original" url={item.url} />}
          <Action.CopyToClipboard
            title="Copy Passage"
            content={match.snippet}
            shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
          />
          <Action.CopyToClipboard title="Copy Link" content={link} shortcut={Keyboard.Shortcut.Common.Copy} />
          <Action
            title={detail ? "Hide Passage" : "Show Passage"}
            icon={Icon.AppWindowSidebarLeft}
            onAction={toggle}
            shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
          />
        </ActionPanel>
      }
    />
  );
}
