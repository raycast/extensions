// One list for every command: a Kern view (Today, No Space, Upcoming, To Do, Later) or Search.
import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";

import { AccountChanged, asAccount, call, currentAccount } from "../kern";
import {
  NO_SPACE,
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

/** The account signed in on this Mac, read afresh at every launch, never from a saved copy. */
export function useAccount() {
  // a failure is shown in the view (LoadFailed), not in a toast as well
  return usePromise(currentAccount, [], { onError: () => undefined });
}

/** What a saved copy's loader does on failure: a sign-in that changed to another account reloads under that account
 *  (`changed`); anything else is said in a toast with Retry when `toast()` says so (older data on screen; otherwise the
 *  view says it). */
export function onLoadError(changed: () => void, toast: () => boolean, title: string, retry: () => void) {
  return (e: Error) => {
    if (e instanceof AccountChanged) return changed();
    if (toast())
      void showFailureToast(e, {
        title,
        primaryAction: {
          title: "Retry",
          onAction: (t) => {
            void t.hide();
            retry();
          },
        },
      });
  };
}

/** A load that failed with nothing saved to show: the reason and Retry, never an empty list. */
export function LoadFailed(props: { error: Error; retry: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title="Couldn't load your tasks from Kern"
      description={props.error.message}
      actions={
        <ActionPanel>
          <Action title="Retry" icon={Icon.ArrowClockwise} onAction={props.retry} />
        </ActionPanel>
      }
    />
  );
}

const EMPTY: Record<View | "search", string> = {
  today: "Nothing for today.",
  inbox: "Everything has a space.",
  upcoming: "Nothing coming up.",
  todo: "Nothing to do.",
  later: "Nothing for later.",
  search: "No tasks found.",
};

/** Which account is signed in comes first: the list below is made afresh for each account (its `key`), and every copy it
 *  saves is keyed by the account, so after a sign-out and a sign-in as someone else nothing of the first account shows. */
export default function TaskList(props: { view: View | "search" }) {
  const account = useAccount();
  if (!account.data)
    return (
      <List isLoading={account.isLoading}>
        {account.error ? <LoadFailed error={account.error} retry={() => void account.revalidate()} /> : null}
      </List>
    );
  return (
    <AccountTaskList
      key={account.data}
      uid={account.data}
      view={props.view}
      accountChanged={() => void account.revalidate()}
    />
  );
}

function AccountTaskList(props: { uid: string; view: View | "search"; accountChanged: () => void }) {
  const { uid, view } = props;
  const search = view === "search";
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("open");
  const showing = useRef(false);
  const ctx = useCachedPromise((u: string) => asAccount(u, () => call<Context>("get_context")), [uid], {
    keepPreviousData: true,
    // without its spaces and labels the Move and Labels menus are empty: always say so
    onError: onLoadError(
      props.accountChanged,
      () => true,
      "Couldn't load your spaces and labels from Kern",
      () => void ctx.revalidate(),
    ),
  });

  const { data, error, isLoading, mutate, revalidate } = useCachedPromise(
    (u: string, v: View | "search", q: string, s: Scope) =>
      asAccount(u, async () => {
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
      }),
    [uid, view, search ? query : "", search ? scope : "open"],
    {
      keepPreviousData: true,
      onError: onLoadError(
        props.accountChanged,
        () => showing.current,
        "Couldn't refresh from Kern",
        () => reload(),
      ),
    },
  );
  showing.current = data !== undefined;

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

    const where = [t.space ?? NO_SPACE, t.section].filter(Boolean).join(" › ");
    const link = taskLink(t, uid);
    return (
      <List.Item
        key={t.id}
        id={t.id}
        title={t.title}
        subtitle={place ? where : t.brief}
        icon={statusIcon(t)}
        keywords={[t.space ?? NO_SPACE, t.section ?? "", ...(t.labels ?? []), t.number ? `#${t.number}` : ""].filter(
          Boolean,
        )}
        accessories={accessories}
        actions={
          <TaskActions
            task={t}
            uid={uid}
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
      const s = [t.space ?? NO_SPACE, t.section].filter(Boolean).join(" › ");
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
      {error && !data ? (
        <LoadFailed error={error} retry={reload} />
      ) : (
        <List.EmptyView icon={Icon.CheckCircle} title={isLoading ? "Loading…" : EMPTY[view]} />
      )}
      {body}
    </List>
  );
}
