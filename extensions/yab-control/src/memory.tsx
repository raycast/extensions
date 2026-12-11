import { Action, ActionPanel, Detail, Icon, Keyboard, List, showInFinder } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { join } from "node:path";
import { useMemo, useState } from "react";
import { listMemoryPages, MemoryMatch, memoryPath, searchMemory, showMemoryPage } from "./lib/agent";
import { withoutImages } from "./lib/markdown";
import { bringYabForward } from "./lib/ui";
import { errorMessage } from "./lib/yab";

/** The pages Yab's agent reads at the start of every task sit at the top level. */
const TOP_LEVEL = "Briefs";

function folderOf(file: string): string {
  const slash = file.indexOf("/");
  if (slash < 0) return TOP_LEVEL;
  const folder = file.slice(0, slash);
  return folder.charAt(0).toUpperCase() + folder.slice(1);
}

function pageName(file: string): string {
  return file.slice(file.lastIndexOf("/") + 1).replace(/\.md$/, "");
}

/** The first line of a match, without the markdown marks around it. */
function matchTitle(match: MemoryMatch): string {
  const line = match.text.split("\n").find((candidate) => candidate.trim()) ?? "";
  const plain = line
    .replace(/^\s*(?:[-*+]|#+|>)\s+/, "")
    .replace(/[*_`]/g, "")
    .trim();
  return plain || pageName(match.file);
}

async function showPageInFinder(file: string) {
  try {
    await showInFinder(join(await memoryPath(), file));
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't Show the Page" });
  }
}

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const query = searchText.trim();
  const isSearching = query.length >= 2;

  const pages = useCachedPromise(listMemoryPages, [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't Read Yab's Memory" },
  });
  const matches = useCachedPromise(searchMemory, [query], {
    execute: isSearching,
    keepPreviousData: true,
    failureToastOptions: { title: "Couldn't Search Yab's Memory" },
  });

  const sections = useMemo(() => {
    const lowered = query.toLowerCase();
    const folders = new Map<string, string[]>();
    for (const file of pages.data ?? []) {
      if (lowered && !file.toLowerCase().includes(lowered)) continue;
      const folder = folderOf(file);
      folders.set(folder, [...(folders.get(folder) ?? []), file]);
    }
    return [...folders].sort(([a], [b]) => {
      if (a === TOP_LEVEL) return -1;
      if (b === TOP_LEVEL) return 1;
      return a.localeCompare(b);
    });
  }, [pages.data, query]);

  const found = isSearching ? (matches.data ?? []) : [];
  const error = pages.error ?? (isSearching ? matches.error : undefined);

  function refresh() {
    pages.revalidate();
    if (isSearching) matches.revalidate();
  }

  return (
    <List
      isLoading={pages.isLoading || (isSearching && matches.isLoading)}
      onSearchTextChange={setSearchText}
      throttle
      searchBarPlaceholder="Search what the agent remembers"
    >
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.Book}
        title={error ? "Couldn't Read Yab's Memory" : query ? "Nothing Remembered About That" : "No Memory Pages"}
        description={error ? errorMessage(error) : undefined}
        actions={
          <ActionPanel>
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
            <Action title="Open Yab" icon={Icon.AppWindow} onAction={bringYabForward} />
          </ActionPanel>
        }
      />
      {found.length > 0 && (
        <List.Section title="Matches" subtitle={String(found.length)}>
          {found.map((match) => (
            <List.Item
              key={`${match.file}:${match.line}`}
              icon={Icon.MagnifyingGlass}
              title={matchTitle(match)}
              subtitle={match.file}
              accessories={[{ text: `Line ${match.line}` }]}
              actions={<PageActions file={match.file} excerpt={match.text} />}
            />
          ))}
        </List.Section>
      )}
      {sections.map(([folder, files]) => (
        <List.Section key={folder} title={folder} subtitle={String(files.length)}>
          {files.map((file) => (
            <List.Item key={file} icon={Icon.Document} title={pageName(file)} actions={<PageActions file={file} />} />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

function PageActions({ file, excerpt }: { file: string; excerpt?: string }) {
  return (
    <ActionPanel title={file}>
      <ActionPanel.Section>
        <Action.Push title="Read Page" icon={Icon.Book} target={<MemoryPage file={file} />} />
        {excerpt ? (
          <Action.CopyToClipboard title="Copy Match" content={excerpt} shortcut={Keyboard.Shortcut.Common.Copy} />
        ) : null}
        <Action.CopyToClipboard title="Copy Page Name" content={file} />
        <Action title="Show in Finder" icon={Icon.Finder} onAction={() => showPageInFinder(file)} />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

function MemoryPage({ file }: { file: string }) {
  const { data, isLoading, error, revalidate } = useCachedPromise(showMemoryPage, [file], {
    failureToastOptions: { title: "Couldn't Read the Page" },
  });
  const markdown = error ? `> ${errorMessage(error)}` : withoutImages(data ?? "");

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Memory Page"
      markdown={markdown}
      actions={
        <ActionPanel title={file}>
          {data ? (
            <Action.CopyToClipboard title="Copy Page" content={data} shortcut={Keyboard.Shortcut.Common.Copy} />
          ) : null}
          <Action.CopyToClipboard title="Copy Page Name" content={file} />
          <Action title="Show in Finder" icon={Icon.Finder} onAction={() => showPageInFinder(file)} />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    />
  );
}
