import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { formatMinutes, indexProjects, matches, minutesByProject, projectColor, weekRange } from "../lib/model";
import { runAction, tsm } from "../lib/tsm";
import { ErrorEmptyView } from "./ErrorView";
import { FocusSubmenu, startFocus } from "./FocusSubmenu";

async function loadFocusData() {
  const c = tsm();
  const week = weekRange();
  const [projects, customers, focus, context, sheets] = await Promise.all([
    c.getProjects(),
    c.getCustomers(),
    c.getFocus(),
    c.getDisplayContext(),
    c.getTimesheets(week.start, week.end),
  ]);
  return { rows: indexProjects(projects, customers), focus, context, week: minutesByProject(sheets || []) };
}

/**
 * Projects to focus on (every capture goes to the chosen project for a while, without AI detection).
 * `query` / `minutes` come from the command arguments: "focus acme 2h" starts at once when one project matches.
 */
export function FocusProjects({
  query = "",
  minutes,
  onDone,
  navigationTitle,
}: {
  query?: string;
  minutes?: number;
  onDone?: () => void;
  /** Only when pushed from another view: a command's root view keeps the title Raycast gives it */
  navigationTitle?: string;
}) {
  const [search, setSearch] = useState(query);
  const { data, isLoading, error, revalidate } = useCachedPromise(loadFocusData, [], { keepPreviousData: true });
  const started = useRef(false);

  const visible = (data?.rows || []).filter((p) => matches(search, p.name, p.customer?.name, p.description));

  // Argument shortcut: one match and a duration -> start without asking
  useEffect(() => {
    if (started.current || isLoading || !data || !query.trim() || !minutes) return;
    const hits = data.rows.filter((p) => matches(query, p.name, p.customer?.name));
    if (hits.length === 1) {
      started.current = true;
      startFocus(hits[0], minutes, onDone);
    }
  }, [data, isLoading]);

  if (error && !data) {
    return (
      <List>
        <ErrorEmptyView error={error} onRetry={revalidate} />
      </List>
    );
  }

  const focus = data?.focus;
  return (
    <List
      isLoading={isLoading}
      searchText={search}
      onSearchTextChange={setSearch}
      filtering={false}
      searchBarPlaceholder="Focus on project…"
      navigationTitle={navigationTitle}
    >
      {focus?.active && (
        <List.Section title="Current Focus">
          <List.Item
            icon={{ source: Icon.Center, tintColor: Color.Green }}
            title={focus.project_name || "Project"}
            subtitle={focus.customer_name}
            accessories={[{ text: `${formatMinutes(focus.remaining_minutes)} left` }]}
            actions={
              <ActionPanel>
                <Action
                  title="End Focus"
                  icon={Icon.XMarkCircle}
                  onAction={() =>
                    runAction("Ending focus", () => tsm().endFocus(), "Focus ended").then(() => {
                      revalidate();
                      onDone?.();
                    })
                  }
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title="Projects" subtitle={minutes ? `for ${formatMinutes(minutes)}` : undefined}>
        {visible.map((p) => (
          <List.Item
            key={p.id}
            icon={{ source: Icon.CircleFilled, tintColor: projectColor(p.id, p.color) }}
            title={p.name}
            subtitle={p.customer?.name}
            accessories={[{ text: formatMinutes(data?.week?.[p.id]), tooltip: "This week" }]}
            actions={
              <ActionPanel>
                {minutes ? (
                  <Action
                    title={`Focus for ${formatMinutes(minutes)}`}
                    icon={Icon.Center}
                    onAction={() => startFocus(p, minutes, onDone)}
                  />
                ) : null}
                <FocusSubmenu project={p} context={data?.context} onDone={onDone} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {!isLoading && visible.length === 0 && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No project matches"
          description="Create projects in TimesheetMe."
        />
      )}
    </List>
  );
}
