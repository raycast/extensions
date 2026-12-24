import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  PopToRootType,
  closeMainWindow,
  getPreferenceValues,
  showHUD,
  Keyboard,
} from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { BbError, loadThreads } from "./lib/bb";
import { groupAll, shortAgo, type ListedThread } from "./lib/threads";
import { BB_APP, LOOK, showInBb } from "./lib/ui";

type Prefs = { bbPath?: string; sampleData?: boolean };
type Groups = ReturnType<typeof groupAll>;

const EMPTY: Groups = { needYou: [], running: [], rest: [] };

export default function SearchThreads() {
  const { bbPath = "", sampleData = false } = getPreferenceValues<Prefs>();
  const [groups, setGroups] = useState<Groups>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // Raycast filters the rows itself, so section counts would be wrong while searching: hide them then.
  const [searchText, setSearchText] = useState("");

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const { threads, projects } = await loadThreads(bbPath, sampleData);
      setGroups(groupAll(threads, projects));
      setError(null);
    } catch (e) {
      setError(e instanceof BbError ? e.message : "Something went wrong reading bb");
      setGroups(EMPTY);
    } finally {
      setIsLoading(false);
    }
  }, [bbPath, sampleData]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function openThread(t: ListedThread) {
    await closeMainWindow({ popToRootType: PopToRootType.Immediate });
    const failed = await showInBb(bbPath, t.id);
    if (failed) await showHUD(`Couldn't open "${t.title}": ${failed}`);
  }

  const now = Date.now();

  function row(t: ListedThread) {
    const look = t.reason ? LOOK[t.reason] : null;
    return (
      <List.Item
        key={t.id}
        id={t.id}
        title={t.title}
        subtitle={t.project}
        keywords={[t.project, t.id]}
        icon={
          look
            ? { value: { source: look.icon, tintColor: look.color }, tooltip: look.label }
            : { source: Icon.Circle, tintColor: Color.SecondaryText }
        }
        accessories={[
          ...(look ? [{ tag: { value: look.label, color: look.color } }] : []),
          { text: shortAgo(t.at, now), tooltip: new Date(t.at).toLocaleString() },
        ]}
        actions={
          <ActionPanel>
            <Action title="Open in bb" icon={Icon.AppWindow} onAction={() => openThread(t)} />
            <Action.CopyToClipboard title="Copy Thread ID" content={t.id} />
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={refresh}
            />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
      filtering
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search bb threads by title or project"
    >
      {error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Can't reach bb"
          description={error}
          actions={
            <ActionPanel>
              <Action.Open title="Open bb" target={BB_APP} icon={Icon.AppWindow} />
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={refresh} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView icon={Icon.MagnifyingGlass} title="No matching threads" />
      )}
      <List.Section title="Needs you" subtitle={searchText ? undefined : count(groups.needYou)}>
        {groups.needYou.map(row)}
      </List.Section>
      <List.Section title="Running" subtitle={searchText ? undefined : count(groups.running)}>
        {groups.running.map(row)}
      </List.Section>
      <List.Section title="Everything else" subtitle={searchText ? undefined : count(groups.rest)}>
        {groups.rest.map(row)}
      </List.Section>
    </List>
  );
}

function count(items: unknown[]) {
  return items.length ? String(items.length) : undefined;
}
