// Everything you can do to a task, with the keys of Kern for Mac (D done, T today, ⇧D deadline,
// L labels, M move, ⇧C copy link) behind ⌘, because Raycast's search field takes plain letters. When is
// ⌘S as in Things; Priority is ⌘⇧P because Raycast keeps ⌘P for its own dropdown.
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { KernError, call } from "../kern";
import {
  NO_SPACE,
  type Context,
  PRIORITIES,
  type Priority,
  type Status,
  type Task,
  addDays,
  dayName,
  dayOf,
  nextWeek,
  thisWeekend,
  tomorrow,
} from "../model";
import TaskDetail from "./TaskDetail";

/** Runs one change; `remove` takes the task off the list at once (done, canceled, trashed), `undo` puts an
 *  Undo on the toast, and `onError` may take over a refusal (returning true hides the failure toast). */
export type Change = (
  title: string,
  work: () => Promise<unknown>,
  options?: {
    remove?: boolean;
    undo?: () => Promise<unknown>;
    onError?: (e: unknown) => boolean;
    /** A line for the toast from Kern's answer (such as which dates Later cleared). */
    detail?: (result: unknown) => string | undefined;
  },
) => Promise<void>;

/** The list's or the task page's way of running a change: a toast while it runs, then a reload. */
export function makeChange(
  mutate: (
    p: Promise<unknown>,
    o?: { optimisticUpdate?: (d: Task[] | undefined) => Task[] | undefined },
  ) => Promise<unknown>,
  id: () => string,
): Change {
  return async (title, work, options) => {
    const toast = await showToast({ style: Toast.Style.Animated, title });
    try {
      const running = work();
      await mutate(
        running,
        options?.remove ? { optimisticUpdate: (rows) => rows?.filter((t) => t.id !== id()) } : undefined,
      );
      toast.style = Toast.Style.Success;
      const detail = options?.detail?.(await running);
      if (detail) toast.message = detail;
      const undo = options?.undo;
      if (undo) {
        toast.primaryAction = {
          title: "Undo",
          shortcut: { modifiers: ["cmd"], key: "z" },
          onAction: async () => {
            try {
              await mutate(undo());
              await showToast({ style: Toast.Style.Success, title: "Undone" });
            } catch (e) {
              await showFailureToast(e, { title: "Couldn't undo" });
            }
          },
        };
      }
    } catch (e) {
      if (options?.onError?.(e)) {
        await toast.hide();
        return;
      }
      toast.style = Toast.Style.Failure;
      toast.title = e instanceof KernError ? "Kern said no" : "Couldn't reach Kern";
      toast.message = e instanceof Error ? e.message : String(e);
    }
  };
}

const check = (on: boolean) => (on ? Icon.Checkmark : undefined);

export default function TaskActions(props: {
  task: Task;
  /** The signed-in account the list was loaded for. */
  uid: string;
  context: Context | undefined;
  link: string | undefined;
  change: Change;
  /** On the task page Enter completes; in a list it opens the page. */
  onPage?: boolean;
  /** Reloads the list behind the task page after a change there. */
  onListChange?: () => void;
  refresh: () => void;
}) {
  const { task: t, context: ctx, change, link } = props;
  const { push, pop } = useNavigation();
  const today = ctx?.today ?? dayOf(new Date());
  const open = t.status === "todo" || t.status === "later";
  const name = `“${t.title}”`;

  const setStatus = (status: Status, subtasks?: "complete" | "keep") =>
    call("set_status", { id: t.id, status, ...(subtasks ? { subtasks } : {}) });

  /** Done or canceled. With open subtasks the server refuses and names them; then ask, as the app does.
   *  A repeating task has no Undo: completing it already made the next one. */
  const finish = (status: "done" | "canceled") => {
    const title = `${status === "done" ? "Completed" : "Canceled"} ${name}`;
    return change(title, () => setStatus(status), {
      remove: true,
      undo: t.rrule ? undefined : () => setStatus(t.status),
      onError: (e) => {
        if (!(e instanceof KernError && /still open/.test(e.message))) return false;
        push(
          <OpenSubtasks
            status={status}
            reason={e.message.split(". Nothing changed")[0]}
            onChoose={(subtasks) => {
              pop();
              void change(title, () => setStatus(status, subtasks), { remove: true });
            }}
          />,
        );
        return true;
      },
    });
  };

  const setWhen = (day: string | null, label: string) =>
    change(day ? `${label}: ${name}` : `Cleared the date of ${name}`, () =>
      call("update_task", { id: t.id, when: day }),
    );

  async function toLater() {
    if (t.status === "later") return;
    // Later never has a date (docs/ux.md, rule 4): say what goes before it goes
    if (
      t.when &&
      !(await confirmAlert({
        title: "Move to Later?",
        message: `Later has no date, so ${dayName(t.when, today)} will be cleared. A deadline stays.`,
        primaryAction: { title: "Move to Later" },
      }))
    )
      return;
    // its open subtasks move with it and lose their dates too: Kern's answer says which
    await change(`Moved ${name} to Later`, () => setStatus("later"), {
      detail: (r) => (r as { tell_the_user?: string } | undefined)?.tell_the_user,
    });
  }

  const setDeadline = (day: string | null) =>
    change(day ? `Deadline ${dayName(day, today)}: ${name}` : `Removed the deadline of ${name}`, () =>
      call("update_task", { id: t.id, deadline: day }),
    );

  const setPriority = (p: Priority | null) =>
    change(`Priority ${p ?? "none"}: ${name}`, () => call("update_task", { id: t.id, priority: p }));
  const toggleLabel = (label: string, on: boolean) =>
    change(on ? `Removed “${label}”` : `Added “${label}”`, () =>
      call(on ? "remove_labels" : "add_labels", { id: t.id, labels: [label] }),
    );
  const move = (spaceId: string | null, sectionId: string | null, where: string) =>
    change(`Moved ${name} to ${where}`, () =>
      call("move_task", { id: t.id, space_id: spaceId, section_id: sectionId }),
    );

  async function trash() {
    if (
      await confirmAlert({
        title: "Move to Trash?",
        message: `${t.title}\n\nYou can bring it back from Trash in Kern.`,
        icon: { source: Icon.Trash, tintColor: Color.Red },
        primaryAction: { title: "Move to Trash", style: Alert.ActionStyle.Destructive },
      })
    ) {
      await change(`Moved ${name} to Trash`, () => call("trash_task", { id: t.id }), {
        remove: true,
        undo: () => call("trash_task", { id: t.id, action: "restore" }),
      });
    }
  }

  const labelsOn = new Set((t.labels ?? []).map((l) => l.toLowerCase()));
  const pickDay = (date: Date | null) => (date ? dayOf(date) : null);

  return (
    <ActionPanel title={t.title}>
      <ActionPanel.Section>
        {!props.onPage && (
          <Action.Push
            title="Open Task"
            icon={Icon.Sidebar}
            target={<TaskDetail id={t.id} uid={props.uid} context={ctx} link={link} onListChange={props.refresh} />}
          />
        )}
        {open ? (
          <Action
            title="Complete Task"
            icon={Icon.CheckCircle}
            shortcut={{ modifiers: ["cmd"], key: "d" }}
            onAction={() => finish("done")}
          />
        ) : (
          <Action
            title="Reopen Task"
            icon={Icon.Circle}
            shortcut={{ modifiers: ["cmd"], key: "d" }}
            onAction={() => change(`Reopened ${name}`, () => setStatus("todo"))}
          />
        )}
        {open && t.when !== today && (
          <Action
            title="Move to Today"
            icon={{ source: "kern-today.svg", tintColor: Color.Yellow }}
            shortcut={{ modifiers: ["cmd"], key: "t" }}
            onAction={() => setWhen(today, "Today")}
          />
        )}
      </ActionPanel.Section>

      {open && (
        <ActionPanel.Section>
          <ActionPanel.Submenu title="When…" icon={Icon.Calendar} shortcut={Keyboard.Shortcut.Common.Save}>
            <Action
              title="Today"
              icon={{ source: "kern-today.svg", tintColor: Color.Yellow }}
              onAction={() => setWhen(today, "Today")}
            />
            <Action
              title="Tomorrow"
              icon={{ source: Icon.Sunrise, tintColor: Color.Red }}
              onAction={() => setWhen(tomorrow(today), "Tomorrow")}
            />
            <Action
              title="This Weekend"
              icon={{ source: Icon.House, tintColor: Color.Green }}
              onAction={() => setWhen(thisWeekend(today), "This Weekend")}
            />
            <Action title="Next Week" icon={Icon.ArrowRight} onAction={() => setWhen(nextWeek(today), "Next Week")} />
            <Action.PickDate
              title="Pick a Date…"
              icon={Icon.Calendar}
              type={Action.PickDate.Type.Date}
              onChange={(d) => {
                const day = pickDay(d);
                if (day) void setWhen(day, dayName(day, today));
              }}
            />
            <Action title="Later" icon={Icon.Tray} onAction={toLater} />
            {t.when ? <Action title="No Date" icon={Icon.XMarkCircle} onAction={() => setWhen(null, "")} /> : null}
          </ActionPanel.Submenu>
          <ActionPanel.Submenu title="Deadline…" icon={Icon.Flag} shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}>
            <Action title="Today" icon={Icon.Flag} onAction={() => setDeadline(today)} />
            <Action title="Tomorrow" icon={Icon.Flag} onAction={() => setDeadline(tomorrow(today))} />
            <Action title="Next Week" icon={Icon.Flag} onAction={() => setDeadline(nextWeek(today))} />
            <Action title="In Two Weeks" icon={Icon.Flag} onAction={() => setDeadline(addDays(today, 14))} />
            <Action.PickDate
              title="Pick a Date…"
              icon={Icon.Calendar}
              type={Action.PickDate.Type.Date}
              onChange={(d) => {
                const day = pickDay(d);
                if (day) void setDeadline(day);
              }}
            />
            {t.deadline ? (
              <Action title="Remove Deadline" icon={Icon.XMarkCircle} onAction={() => setDeadline(null)} />
            ) : null}
          </ActionPanel.Submenu>
          <ActionPanel.Submenu
            title="Priority…"
            icon={Icon.FullSignal}
            shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
          >
            {PRIORITIES.map((p) => (
              <Action
                key={p.value}
                title={p.title}
                icon={check(t.priority === p.value)}
                onAction={() => setPriority(p.value)}
              />
            ))}
            <Action title="No Priority" icon={check(!t.priority)} onAction={() => setPriority(null)} />
          </ActionPanel.Submenu>
          <ActionPanel.Submenu title="Labels…" icon={Icon.Tag} shortcut={{ modifiers: ["cmd"], key: "l" }}>
            {(ctx?.labels ?? []).map((l) => {
              const on = labelsOn.has(l.name.toLowerCase());
              return (
                <Action
                  key={l.id}
                  title={l.name}
                  icon={on ? Icon.CheckCircle : Icon.Circle}
                  onAction={() => toggleLabel(l.name, on)}
                />
              );
            })}
          </ActionPanel.Submenu>
          {!t.parent_id && (
            <ActionPanel.Submenu title="Move to…" icon={Icon.Folder} shortcut={{ modifiers: ["cmd"], key: "m" }}>
              {(ctx?.spaces ?? []).flatMap((s) => [
                <Action key={s.id} title={s.name} icon={Icon.Folder} onAction={() => move(s.id, null, s.name)} />,
                ...s.sections.map((x) => (
                  <Action
                    key={x.id}
                    title={`${s.name} › ${x.name}`}
                    icon={Icon.Dot}
                    onAction={() => move(s.id, x.id, `${s.name} › ${x.name}`)}
                  />
                )),
              ])}
              {t.space && (
                <Action title={NO_SPACE} icon={Icon.CircleDisabled} onAction={() => move(null, null, NO_SPACE)} />
              )}
            </ActionPanel.Submenu>
          )}
          <Action
            title="Cancel Task"
            icon={Icon.XMarkCircle}
            shortcut={{ modifiers: ["opt", "cmd"], key: "d" }}
            onAction={() => finish("canceled")}
          />
        </ActionPanel.Section>
      )}

      <ActionPanel.Section>
        {link && <Action.CopyToClipboard title="Copy Link" content={link} shortcut={Keyboard.Shortcut.Common.Copy} />}
        <Action.CopyToClipboard title="Copy Title" content={t.title} shortcut={Keyboard.Shortcut.Common.CopyName} />
        <Action.Open
          title="Open in Kern"
          icon={Icon.AppWindow}
          target={`task://open/${t.number ?? t.id}`}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={props.refresh}
        />
        <Action
          title="Move to Trash"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={trash}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

/** The app's question when a parent still has open subtasks: finish them too, or only this task. */
function OpenSubtasks(props: {
  status: "done" | "canceled";
  reason: string;
  onChoose: (s: "complete" | "keep") => void;
}) {
  const done = props.status === "done";
  return (
    <List navigationTitle={props.reason}>
      <List.Section title={props.reason}>
        <List.Item
          title={done ? "Complete All" : "Cancel All"}
          subtitle={done ? "Its subtasks are completed too" : "Its subtasks are canceled too"}
          icon={done ? Icon.CheckCircle : Icon.XMarkCircle}
          actions={
            <ActionPanel>
              <Action title={done ? "Complete All" : "Cancel All"} onAction={() => props.onChoose("complete")} />
            </ActionPanel>
          }
        />
        <List.Item
          title="Keep Them Open"
          subtitle={done ? "Only this task is completed" : "Only this task is canceled"}
          icon={Icon.Circle}
          actions={
            <ActionPanel>
              <Action title="Keep Them Open" onAction={() => props.onChoose("keep")} />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}
