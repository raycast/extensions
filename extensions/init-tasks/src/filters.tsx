import { Action, ActionPanel, Icon, Keyboard, List, open } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { Filter, listAll, profile, request, Todo } from "./api";
import { hasApp, WEB_URL } from "./actions";
import TaskList from "./components/TaskList";
import { Row, Section } from "./data";

async function loadFilters(): Promise<Filter[]> {
  const filters = await listAll<Filter>("/filters", { profile: profile() });
  return filters.filter((f) => !f.trashedAt);
}

type Matches = { data: Todo[]; next_cursor: string | null; occurrences?: { seriesId: string; date: string }[] };

async function loadMatches(id: string): Promise<Row[]> {
  const rows: Row[] = [];
  const series = new Map<string, Todo>();
  let cursor: string | null = null;
  do {
    const page: Matches = await request<Matches>("GET", `/filters/${encodeURIComponent(id)}/todos`, {
      query: { limit: "200", cursor: cursor ?? undefined, profile: profile() },
    });
    for (const todo of page.data) {
      rows.push({ key: todo.id, todo });
      series.set(todo.id, todo);
    }
    for (const occurrence of page.occurrences ?? []) {
      const todo = series.get(occurrence.seriesId);
      if (todo) {
        rows.push({ key: `${todo.id}@${occurrence.date}`, todo, occurrenceDate: occurrence.date });
      }
    }
    cursor = page.next_cursor;
  } while (cursor);
  return rows;
}

async function openFilter(filter: Filter) {
  const id = encodeURIComponent(filter.id);
  await open((await hasApp()) ? `inittasks://widget/filter?id=${id}` : `${WEB_URL}/f/${id}`);
}

export default function Command() {
  const { data, isLoading, revalidate, error } = useCachedPromise(loadFilters);
  const filters = data ?? [];

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter your filters">
      {error && filters.length === 0 ? (
        <List.EmptyView icon={Icon.Warning} title="Couldn't load your filters" description={error.message} />
      ) : (
        <List.EmptyView
          icon={Icon.Filter}
          title={filters.length ? "Nothing matches" : "No filters yet"}
          description={filters.length ? undefined : "Make one in init.Tasks to see it here"}
        />
      )}
      {filters.map((filter) => (
        <List.Item
          key={filter.id}
          title={filter.name}
          icon={Icon.Filter}
          accessories={filter.inert ? [{ tag: "Needs fixing", tooltip: "Open it in init.Tasks to fix it" }] : []}
          actions={
            <ActionPanel>
              <Action.Push title="Show Tasks" icon={Icon.List} target={<FilterTasks filter={filter} />} />
              <Action
                title="Open Filter"
                icon={Icon.AppWindow}
                shortcut={Keyboard.Shortcut.Common.Open}
                onAction={() => openFilter(filter)}
              />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function FilterTasks({ filter }: { filter: Filter }) {
  const { data, isLoading, revalidate, error } = useCachedPromise(
    async (id: string): Promise<Section[]> => [{ title: filter.name, rows: await loadMatches(id) }],
    [filter.id],
  );
  return (
    <TaskList
      sections={data}
      isLoading={isLoading}
      revalidate={revalidate}
      error={error}
      searchBarPlaceholder={`Filter ${filter.name}`}
      emptyTitle="Nothing matches this filter"
      showDates
    />
  );
}
