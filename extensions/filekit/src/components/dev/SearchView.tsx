import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename, dirname, relative } from "node:path";
import { useRef, useState } from "react";
import { openAtLine } from "../../lib/actions/dev-flows";
import { searchFiles } from "../../lib/dev/search";
import { showFailure } from "../../lib/feedback";
import type { Preferences } from "../../lib/prefs";

type Mode = "text" | "case" | "word" | "regex";

/** Searches the selected files or folder for text or a pattern; ↵ opens the match in your editor. */
export function SearchView({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>("text");
  const [scanned, setScanned] = useState(0);
  const abortable = useRef<AbortController>(null);
  const base = paths.length === 1 ? paths[0] : dirname(paths[0]);
  const { data, isLoading, error } = usePromise(
    (q: string, m: Mode) =>
      searchFiles(paths, q, {
        regex: m === "regex",
        caseSensitive: m === "case",
        wholeWord: m === "word",
        signal: abortable.current?.signal,
        onFile: setScanned,
      }),
    [query, mode],
    { execute: query.trim().length >= 2, abortable, onError: () => undefined },
  );
  const hits = query.trim().length >= 2 ? (data?.hits ?? []) : [];
  const groups = new Map<string, typeof hits>();
  for (const h of hits) groups.set(h.path, [...(groups.get(h.path) ?? []), h]);

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      throttle
      onSearchTextChange={setQuery}
      navigationTitle={`Search in ${basename(base)}`}
      searchBarPlaceholder={`Search text in ${paths.length === 1 ? basename(paths[0]) : `${paths.length} items`}…`}
      searchBarAccessory={
        <List.Dropdown tooltip="Match" value={mode} onChange={(v) => setMode(v as Mode)}>
          <List.Dropdown.Item value="text" title="Text" />
          <List.Dropdown.Item value="case" title="Match Case" />
          <List.Dropdown.Item value="word" title="Whole Word" />
          <List.Dropdown.Item value="regex" title="Regular Expression" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={{ source: "search-in-files.png" }}
        title={
          error
            ? "Search failed"
            : query.trim().length < 2
              ? "Type at least 2 characters"
              : isLoading
                ? `Searching… ${scanned} files`
                : "No matches"
        }
        description={
          error?.message ??
          (data && query
            ? `${data.filesScanned} text files searched. .gitignore and build folders are skipped.`
            : "Text files only; binaries and files over 10 MB are skipped.")
        }
      />
      {[...groups.entries()].map(([file, list]) => (
        <List.Section key={file} title={relative(base, file) || basename(file)} subtitle={`${list.length}`}>
          {list.map((h) => (
            <List.Item
              key={`${file}:${h.line}`}
              title={h.preview}
              accessories={[{ text: `${h.line}:${h.column}` }]}
              icon={{ fileIcon: file }}
              actions={
                <ActionPanel>
                  <Action
                    title="Open in Editor at Line"
                    icon={Icon.Code}
                    onAction={() => openAtLine(file, h.line, h.column, prefs).catch(showFailure)}
                  />
                  <Action.ShowInFinder path={file} />
                  <Action.CopyToClipboard
                    title="Copy Line"
                    content={h.preview}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action.CopyToClipboard
                    title="Copy Location"
                    content={`${file}:${h.line}:${h.column}`}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
      {data?.truncated && (
        <List.Section title="Note">
          <List.Item title="Showing the first 1,000 matches" icon={{ source: Icon.Info }} />
        </List.Section>
      )}
    </List>
  );
}
