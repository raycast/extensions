// One list for every command: a Kern view (Today, Inbox, Upcoming, To Do, Later) or Search.
import { Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";

import { call, userId } from "../kern";
import {
  type Context,
  type Task,
  type View,
  VIEW_TITLES,
  dayName,
  dayOf,
  deadlineText,
  priorityIcon,
  statusIcon,
  taskLink,
} from "../model";
import TaskActions, { makeChange } from "./TaskActions";

type Scope = "open" | "finished";

export function useContext() {
  return useCachedPromise(() => call<Context>("get_context"), [], { keepPreviousData: true });
}

export function useUserId() {
  return useCachedPromise(() => userId(), []).data;
}

const EMPTY: Record<View | "search", string> = {
  today: "Nothing for today.",
  inbox: "Inbox is empty.",
  upcoming: "Nothing coming up.",
  todo: "Nothing to do.",
  later: "Nothing for later.",
  search: "No tasks found.",
};

export default function TaskList(props: { view: View | "search" }) {
  const { view } = props;
  const search = view === "search";
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("open");
  const ctx = useContext();
  const uid = useUserId();

  const { data, isLoading, mutate, revalidate } = useCachedPromise(
    async (v: View | "search", q: string, s: Scope) => {
      if (v !== "search") return call<Task[]>("list_tasks", { view: v, limit: 500 });
      const status = s === "open" ? ["todo", "later"] : ["done", "canceled"];
      if (!q.trim() && s === "finished") {
        // newest first, done and canceled together
        const [done, canceled] = await Promise.all([
          call<Task[]>("list_tasks", { view: "done", limit: 100 }),
          call<Task[]>("list_tasks", { view: "canceled", limit: 50 }),
        ]);
        return [...done, ...canceled].sort((a, b) => (b.completed_on ?? "").localeCompare(a.completed_on ?? ""));
      }
      return call<Task[]>("search_tasks", {
        ...(q.trim() ? { query: q.trim() } : {}),
        status,
        limit: q.trim() ? 100 : 300,
      });
    },
    [view, search ? query : "", search ? scope : "open"],
    { keepPreviousData: true },
  );

  const context = ctx.data;
  const today = context?.today ?? dayOf(new Date());
  const tasks = data ?? [];
  const reload = () => {
    void revalidate();
    void ctx.revalidate();
  };

  function item(t: Task, place: boolean) {
    const accessories: List.Item.Accessory[] = [];
    if (t.needs_ai_filing) accessories.push({ tag: { value: "Filing", color: Color.SecondaryText } });
    // The connector's field keeps its name, `overdue`; the apps call these tasks Earlier (a plan that passed, not a promise).
    // Orange is the colour of their earlier-day pills. Red is only for a deadline that has come (below).
    if (t.overdue) accessories.push({ tag: { value: "Earlier", color: Color.Orange } });
    if (t.when && view !== "today" && view !== "upcoming" && t.status !== "done" && t.status !== "canceled")
      accessories.push({ icon: Icon.Calendar, text: dayName(t.when, today), tooltip: "When" });
    if (t.deadline && t.status !== "done" && t.status !== "canceled") {
      const due = t.deadline <= today;
      accessories.push({
        icon: { source: Icon.Flag, tintColor: due ? Color.Red : Color.SecondaryText },
        text: { value: deadlineText(t.deadline, today), color: due ? Color.Red : undefined },
        tooltip: `Deadline ${dayName(t.deadline, today)}`,
      });
    }
    if (t.completed_on) accessories.push({ text: dayName(t.completed_on, today), tooltip: "Finished" });
    for (const l of (t.labels ?? []).slice(0, 2)) accessories.push({ tag: l });
    if (t.priority) accessories.push({ icon: priorityIcon(t.priority), tooltip: `Priority: ${t.priority}` });
    if (t.rrule) accessories.push({ icon: Icon.Repeat, tooltip: "Repeats" });

    const where = [t.space ?? "Inbox", t.section].filter(Boolean).join(" › ");
    const link = uid ? taskLink(t, uid) : undefined;
    return (
      <List.Item
        key={t.id}
        id={t.id}
        title={t.title}
        subtitle={place ? where : t.brief}
        icon={statusIcon(t)}
        keywords={[t.space ?? "Inbox", t.section ?? "", ...(t.labels ?? []), t.number ? `#${t.number}` : ""].filter(
          Boolean,
        )}
        accessories={accessories}
        actions={
          <TaskActions
            task={t}
            context={context}
            link={link}
            change={makeChange(mutate, () => t.id)}
            refresh={reload}
          />
        }
      />
    );
  }

  // grouping: Upcoming by day, To Do and Later by Space (as Kern for Mac groups them), the rest flat
  let body: React.ReactNode;
  if (view === "upcoming") {
    const days = new Map<string, Task[]>();
    for (const t of tasks) {
      const d = t.when ?? t.deadline ?? today;
      days.set(d, [...(days.get(d) ?? []), t]);
    }
    body = [...days].map(([d, rows]) => (
      <List.Section key={d} title={dayName(d, today)} subtitle={d}>
        {rows.map((t) => item(t, true))}
      </List.Section>
    ));
  } else if (view === "todo" || view === "later") {
    const spaces = new Map<string, Task[]>();
    for (const t of tasks) {
      const s = [t.space ?? "Inbox", t.section].filter(Boolean).join(" › ");
      spaces.set(s, [...(spaces.get(s) ?? []), t]);
    }
    const order = (context?.spaces ?? []).flatMap((s) => [s.name, ...s.sections.map((x) => `${s.name} › ${x.name}`)]);
    const rank = (k: string) => (order.indexOf(k) < 0 ? order.length : order.indexOf(k));
    body = [...spaces]
      .sort(([a], [b]) => rank(a) - rank(b))
      .map(([s, rows]) => (
        <List.Section key={s} title={s}>
          {rows.map((t) => item(t, false))}
        </List.Section>
      ));
  } else {
    body = tasks.map((t) => item(t, view !== "inbox"));
  }

  const title = search ? "Search Tasks" : VIEW_TITLES[view];
  return (
    <List
      isLoading={isLoading || ctx.isLoading}
      navigationTitle={title}
      searchBarPlaceholder={search ? "Search your tasks…" : `Filter ${title}…`}
      {...(search ? { filtering: false, throttle: true, onSearchTextChange: setQuery } : {})}
      searchBarAccessory={
        search ? (
          <List.Dropdown tooltip="Which tasks" value={scope} onChange={(v) => setScope(v as Scope)}>
            <List.Dropdown.Item title="Open Tasks" value="open" />
            <List.Dropdown.Item title="Done and Canceled" value="finished" />
          </List.Dropdown>
        ) : undefined
      }
    >
      <List.EmptyView icon={Icon.CheckCircle} title={isLoading ? "Loading…" : EMPTY[view]} />
      {body}
    </List>
  );
}
