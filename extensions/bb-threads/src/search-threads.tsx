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
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { loadThreads, openBbApp } from "./lib/bb";
import { groupAll, shortAgo, type ListedThread } from "./lib/threads";
import { LOOK, showInBb } from "./lib/ui";

type Groups = ReturnType<typeof groupAll>;

const EMPTY: Groups = { needYou: [], running: [], rest: [] };

async function loadGroups(bbPath: string, sampleData: boolean): Promise<Groups> {
  const { threads, projects } = await loadThreads(bbPath, sampleData);
  return groupAll(threads, projects);
}

export default function SearchThreads() {
  const { bbPath = "", sampleData } = getPreferenceValues<Preferences.SearchThreads>();
  // Shows the last list straight away while bb is asked again.
  const {
    data: groups = EMPTY,
    error,
    isLoading,
    revalidate: refresh,
  } = useCachedPromise(loadGroups, [bbPath, sampleData], { keepPreviousData: true });
  // Raycast filters the rows itself, so section counts would be wrong while searching: hide them then.
  const [searchText, setSearchText] = useState("");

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
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Open bb"
                icon={Icon.AppWindow}
                onAction={() => openBbApp().catch((e: Error) => showHUD(e.message))}
              />
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No matching threads"
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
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
