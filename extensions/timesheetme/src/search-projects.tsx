import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { AddEntryForm } from "./components/AddEntryForm";
import { ErrorEmptyView } from "./components/ErrorView";
import { FocusSubmenu } from "./components/FocusSubmenu";
import {
  formatMinutes,
  formatMoney,
  indexProjects,
  localDay,
  minutesByProject,
  projectColor,
  weekRange,
} from "./lib/model";
import { openInApp, tsm } from "./lib/tsm";

async function loadProjects() {
  const c = tsm();
  const now = new Date();
  const week = weekRange(now);
  const monthStart = localDay(new Date(now.getFullYear(), now.getMonth(), 1));
  const [projects, customers, context, weekSheets, monthSheets] = await Promise.all([
    c.getProjects(),
    c.getCustomers(),
    c.getDisplayContext(),
    c.getTimesheets(week.start, week.end),
    c.getTimesheets(monthStart, localDay(now)),
  ]);
  return {
    rows: indexProjects(projects, customers),
    customers: customers.filter((cu) => cu.id !== "unassigned"),
    context,
    week: minutesByProject(weekSheets || []),
    month: minutesByProject(monthSheets || []),
  };
}

/** "Search Projects & Customers": hours this week / month, rate; focus, log time, open in the app. */
export default function SearchProjects() {
  const { data, isLoading, error, revalidate } = useCachedPromise(loadProjects, [], { keepPreviousData: true });

  if (error && !data) {
    return (
      <List>
        <ErrorEmptyView error={error} onRetry={revalidate} />
      </List>
    );
  }

  const sections = new Map<string, NonNullable<typeof data>["rows"]>();
  for (const p of data?.rows || []) {
    const key = p.customer?.name || "No Customer";
    sections.set(key, [...(sections.get(key) || []), p]);
  }
  const withoutProjects = (data?.customers || []).filter((c) => !(c.projects || []).length);
  const ctx = data?.context;

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search projects and customers…">
      {[...sections.entries()].map(([customer, projects]) => (
        <List.Section key={customer} title={customer}>
          {projects.map((p) => {
            const rate = typeof p.hourly_rate === "number" ? p.hourly_rate : ctx?.default_hourly_rate;
            return (
              <List.Item
                key={p.id}
                icon={{ source: Icon.CircleFilled, tintColor: projectColor(p.id, p.color) }}
                title={p.name}
                subtitle={p.description || undefined}
                keywords={[customer, p.id]}
                accessories={[
                  { text: formatMinutes(data?.week?.[p.id]), tooltip: "This week" },
                  { text: formatMinutes(data?.month?.[p.id]), tooltip: "This month" },
                  ...(ctx && typeof rate === "number"
                    ? [{ tag: `${formatMoney(rate, ctx.default_currency)}/h`, tooltip: "Hourly rate" }]
                    : []),
                ]}
                actions={
                  <ActionPanel>
                    <FocusSubmenu project={p} context={ctx} />
                    {p.customer && (
                      <Action.Push
                        title="Add Time Entry"
                        icon={Icon.Plus}
                        shortcut={Keyboard.Shortcut.Common.New}
                        target={<AddEntryForm navigationTitle="Add Time Entry" projectId={p.id} onAdded={revalidate} />}
                      />
                    )}
                    <Action
                      title="Open in TimesheetMe"
                      icon={Icon.AppWindow}
                      shortcut={Keyboard.Shortcut.Common.Open}
                      onAction={() => openInApp(`projects/${encodeURIComponent(p.id)}`)}
                    />
                    <Action.CopyToClipboard title="Copy Project Name" content={p.name} />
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
          })}
        </List.Section>
      ))}
      {withoutProjects.length > 0 && (
        <List.Section title="Customers Without Projects">
          {withoutProjects.map((c) => (
            <List.Item
              key={c.id}
              icon={Icon.Person}
              title={c.name}
              actions={
                <ActionPanel>
                  <Action
                    title="Open Customers in TimesheetMe"
                    icon={Icon.AppWindow}
                    onAction={() => openInApp("customers")}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {!isLoading && !data?.rows.length && (
        <List.EmptyView icon={Icon.Folder} title="No projects yet" description="Create projects in TimesheetMe." />
      )}
    </List>
  );
}
