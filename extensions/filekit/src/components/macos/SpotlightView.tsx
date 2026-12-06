import { Action, ActionPanel, Alert, confirmAlert, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename, dirname } from "node:path";
import { useRef, useState } from "react";
import { tildePath } from "../../lib/actions/paths";
import { parseSearch, spotlightSearch } from "../../lib/macos/spotlight";
import type { Preferences } from "../../lib/prefs";
import { FileActionsList } from "../FileActionsList";
import { AdvancedSearchForm, SearchResultsView } from "../search/SearchViews";
import { createSavedSearchStore, type SavedSearch } from "../../lib/search/saved";
import { describeQuery } from "../../lib/search/query";
import { raycastStorage } from "../../lib/storage/kv";
import { getPrefs } from "../../lib/prefs";

/**
 * Spotlight search with tokens: tag:Red kind:image ext:pdf in:~/Documents days:7 contents:yes.
 * Results open, Quick Look and reveal, and ⌘K offers every File Action.
 */
export function SpotlightView({
  initial = "",
  scope,
  prefs: given,
}: {
  initial?: string;
  prefs?: Preferences;
  scope?: string;
}) {
  const prefs = given ?? getPrefs();
  const [text, setText] = useState(initial);
  const query = parseSearch(text, scope);
  const saved = usePromise(() => createSavedSearchStore(raycastStorage).read());
  const removeSaved = async (s: SavedSearch) => {
    if (
      await confirmAlert({
        title: `Delete “${s.name}”?`,
        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
      })
    )
      await saved.mutate(createSavedSearchStore(raycastStorage).update((list) => list.filter((x) => x.id !== s.id)));
  };
  const advanced = (
    <Action.Push
      title="Advanced Search…"
      icon={Icon.Filter}
      shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
      target={<AdvancedSearchForm prefs={prefs} initialFolder={query.scope} />}
    />
  );
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error } = usePromise(
    (t: string) => spotlightSearch(parseSearch(t, scope), 200, abortable.current?.signal),
    [text],
    {
      execute: text.trim().length >= 2,
      abortable,
      onError: () => undefined,
    },
  );
  const results = text.trim().length >= 2 ? (data ?? []) : [];
  return (
    <List
      isLoading={isLoading}
      filtering={false}
      throttle
      searchText={text}
      onSearchTextChange={setText}
      navigationTitle="Search Files"
      searchBarPlaceholder="Name, or tag:Red kind:pdf ext:key in:~/Documents days:7 contents:yes"
    >
      {text.trim().length < 2 && (
        <>
          <List.Section title="Advanced">
            <List.Item
              title="Advanced Search…"
              subtitle="Combine name, kind, size, dates, contents, tags, checksums and more"
              icon={Icon.Filter}
              actions={<ActionPanel>{advanced}</ActionPanel>}
            />
          </List.Section>
          {(saved.data?.length ?? 0) > 0 && (
            <List.Section title="Saved Searches">
              {saved.data?.map((s) => (
                <List.Item
                  key={s.id}
                  title={s.name}
                  subtitle={describeQuery(s.query)}
                  icon={Icon.MagnifyingGlass}
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title="Run Search"
                        icon={Icon.MagnifyingGlass}
                        target={<SearchResultsView query={s.query} prefs={prefs} name={s.name} />}
                      />
                      <Action
                        title="Delete Saved Search"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() => void removeSaved(s)}
                      />
                      {advanced}
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}
        </>
      )}
      <List.EmptyView
        icon={{ source: "search-files.png" }}
        title={
          error
            ? "Spotlight couldn't search"
            : text.trim().length < 2
              ? "Search by name, tag, kind or date"
              : isLoading
                ? "Searching…"
                : "No files found"
        }
        description={
          error?.message ?? `Searching ${tildePath(query.scope)}. Tokens: tag:, kind:, ext:, in:, days:, contents:yes`
        }
      />
      {results.map((p) => (
        <List.Item
          key={p}
          title={basename(p)}
          subtitle={tildePath(dirname(p))}
          icon={{ fileIcon: p }}
          quickLook={{ path: p }}
          actions={
            <ActionPanel>
              <Action.Open title="Open" target={p} />
              <Action.ShowInFinder path={p} />
              <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
              <Action.Push
                title="File Actions…"
                icon={{ source: "file-actions.png" }}
                shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                target={<FileActionsList paths={[p]} />}
              />
              <Action.CopyToClipboard title="Copy Path" content={p} shortcut={Keyboard.Shortcut.Common.Copy} />
              <Action.Push
                title="File Actions on All Results"
                icon={Icon.List}
                target={<FileActionsList paths={results} />}
              />
              {advanced}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
