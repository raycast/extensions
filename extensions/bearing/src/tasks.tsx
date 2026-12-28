import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { act, call, clock, day, key, priorities, read, run, Task, tint } from "./bearing";
import { TaskForm } from "./new-task";

const plus = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n); // calendar days, so a DST change can't skip one
  return key(d);
};
const nextMonday = () => plus((8 - new Date().getDay()) % 7 || 7);

export default function Tasks() {
  const [area, setArea] = useState("");
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(() => read<Task[]>("list_tasks"), [], {
    keepPreviousData: true,
  });

  /** Runs a change, showing it at once and undoing it if Bearing refuses. */
  const change = (t: Task, label: string, done: string, name: string, args: object, edit: (l: Task[]) => Task[]) =>
    act(label, () => mutate(call(name, { id: t.id, ...args }), { optimisticUpdate: (l) => edit(l ?? []) }), done);
  const patch = (t: Task, p: Partial<Task>) => (l: Task[]) => l.map((x) => (x.id === t.id ? { ...x, ...p } : x));

  const today = plus(0);
  const tasks = (data ?? [])
    .filter((t) => !area || t.area === area)
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || b.priority - a.priority);
  const sections = [
    { title: "Overdue", items: tasks.filter((t) => t.due && t.due < today) },
    { title: "Today", items: tasks.filter((t) => t.due === today) },
    { title: "Upcoming", items: tasks.filter((t) => t.due && t.due > today) },
    { title: "No Date", items: tasks.filter((t) => !t.due) },
  ];
  const areas = [...new Set((data ?? []).map((t) => t.area).filter((x): x is string => !!x))].sort();

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search open tasks"
      searchBarAccessory={
        <List.Dropdown tooltip="Class or project" value={area} onChange={setArea}>
          <List.Dropdown.Item title="All Tasks" value="" icon={Icon.BulletPoints} />
          <List.Dropdown.Section>
            {areas.map((a) => (
              <List.Dropdown.Item key={a} title={a} value={a} icon={Icon.Folder} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={error ? Icon.ExclamationMark : Icon.CheckCircle}
        title={error ? "Couldn't reach Bearing" : "All clear"}
        description={error?.message ?? "No open tasks. Press ⌘N to add one."}
        actions={
          <ActionPanel>
            {error ? (
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            ) : (
              <Action.Push title="New Task" icon={Icon.Plus} target={<TaskForm onSaved={revalidate} />} />
            )}
            <Action.Open title="Open Bearing" target="bearing://tasks" icon={Icon.AppWindow} />
          </ActionPanel>
        }
      />
      {sections.map((s) => (
        <List.Section key={s.title} title={s.title} subtitle={s.items.length ? String(s.items.length) : undefined}>
          {s.items.map((t) => (
            <List.Item
              key={t.id}
              title={t.title}
              subtitle={[t.area, t.sub_project].filter(Boolean).join(" › ")}
              icon={{ source: Icon.Circle, tintColor: tint(t.priority) }}
              keywords={[t.area, t.sub_project, t.goal].filter((x): x is string => !!x)}
              accessories={[
                ...(t.goal ? [{ icon: Icon.Flag, tooltip: `Goal: ${t.goal}` }] : []),
                ...(t.due && t.time ? [{ text: clock(`${t.due} ${t.time}`) }] : []),
                ...(t.due
                  ? [{ date: { value: day(t.due), color: t.due < today ? Color.Red : undefined }, tooltip: "Due" }]
                  : []),
              ]}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <Action
                      title="Complete"
                      icon={Icon.CheckCircle}
                      onAction={() =>
                        change(t, "Completing", `Completed ${t.title}`, "complete_task", {}, (l) =>
                          l.filter((x) => x.id !== t.id),
                        )
                      }
                    />
                    <Action
                      title="Start Focus"
                      icon={Icon.Play}
                      shortcut={{ modifiers: ["cmd"], key: "f" }}
                      onAction={() => run("Couldn't start focus", () => call("start_focus", { id: t.id }), true)}
                    />
                    <Action
                      title="Block Time in Next Free Slot"
                      icon={Icon.Calendar}
                      shortcut={{ modifiers: ["cmd"], key: "b" }}
                      onAction={() => act("Finding a slot", () => call("time_block", { id: t.id }), "Time blocked")}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <ActionPanel.Submenu
                      title="Set Due Date"
                      icon={Icon.Calendar}
                      shortcut={{ modifiers: ["cmd"], key: "d" }}
                    >
                      {[
                        { title: "Today", due: today },
                        { title: "Tomorrow", due: plus(1) },
                        { title: "Next Monday", due: nextMonday() },
                        { title: "No Date", due: "" },
                      ].map((o) => (
                        <Action
                          key={o.title}
                          title={o.title}
                          onAction={() =>
                            change(
                              t,
                              "Moving",
                              `Due ${o.title.toLowerCase()}`,
                              "update_task",
                              { due: o.due },
                              patch(t, { due: o.due || undefined }),
                            )
                          }
                        />
                      ))}
                    </ActionPanel.Submenu>
                    <Action.PickDate
                      title="Pick Due Date…"
                      type={Action.PickDate.Type.Date}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                      onChange={(d) =>
                        d &&
                        change(t, "Moving", "Due date set", "update_task", { due: key(d) }, patch(t, { due: key(d) }))
                      }
                    />
                    <ActionPanel.Submenu
                      title="Set Priority"
                      icon={Icon.Exclamationmark}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                    >
                      {priorities.map((p) => (
                        <Action
                          key={p.value}
                          title={p.title}
                          icon={{ source: Icon.Circle, tintColor: p.color }}
                          onAction={() =>
                            change(
                              t,
                              "Saving",
                              `${p.title} priority`,
                              "update_task",
                              { priority: p.value },
                              patch(t, { priority: p.value }),
                            )
                          }
                        />
                      ))}
                    </ActionPanel.Submenu>
                    <Action.Push
                      title="Edit Task"
                      icon={Icon.Pencil}
                      shortcut={Keyboard.Shortcut.Common.Edit}
                      target={<TaskForm task={t} onSaved={revalidate} />}
                    />
                    <Action.Push
                      title="New Task"
                      icon={Icon.Plus}
                      shortcut={Keyboard.Shortcut.Common.New}
                      target={<TaskForm onSaved={revalidate} />}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action.CopyToClipboard
                      title="Copy Task Name"
                      content={t.title}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                    <Action.Open
                      title="Open Bearing"
                      target="bearing://tasks"
                      icon={Icon.AppWindow}
                      shortcut={Keyboard.Shortcut.Common.Open}
                    />
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={revalidate}
                    />
                    <Action
                      title="Delete Task"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={async () => {
                        const sure = await confirmAlert({
                          title: `Delete “${t.title}”?`,
                          primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                        });
                        if (sure)
                          change(t, "Deleting", "Deleted", "delete_task", {}, (l) => l.filter((x) => x.id !== t.id));
                      }}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
