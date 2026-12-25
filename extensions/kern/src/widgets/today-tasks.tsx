// The Today widget: your next tasks for today in Kern's order, earlier ones first, each with Kern's square checkbox. A click
// ticks the task off, with Undo on the toast; Enter opens the Today list.
import { Action, ActionPanel, Color, Icon, Toast, Widget, confirmAlert, showToast } from "@raycast/api";
import { useEffect, useRef, useState } from "react";

import { CardActions, emptyState, useKern } from "../components/widget";
import { KernError, SignedOut, call } from "../kern";
import { type Task, dayOf, deadlineText } from "../model";

/** Raycast shows at most 12 tasks; the rest are there to move up when you tick some off. */
const SHOWN = 12;
/** How long the rows hold still after the last tick, in milliseconds, so ticking several never moves the next one away. */
const HOLD = 2000;

export default function TodayWidget() {
  const kern = useKern("today", () => call<Task[]>("list_tasks", { view: "today", limit: SHOWN * 2 }));
  // a ticked task keeps its place, with its box checked, until a moment after the last tick: nothing jumps under the pointer
  const ticked = useRef(new Set<string>());
  const [, redraw] = useState(0);
  const mark = (id: string, on: boolean) => {
    if (on) ticked.current.add(id);
    else ticked.current.delete(id);
    redraw((n) => n + 1);
  };
  // gone from Today: forget the tick, so a task that comes back (reopened elsewhere) comes back unticked
  useEffect(() => {
    if (!kern.data) return;
    const here = new Set(kern.data.map((t) => t.id));
    for (const id of ticked.current) if (!here.has(id)) ticked.current.delete(id);
  }, [kern.data]);

  const held = useRef<NodeJS.Timeout>(undefined);
  const reloadSoon = () => {
    clearTimeout(held.current);
    held.current = setTimeout(() => void kern.reload(), HOLD);
  };
  useEffect(() => () => clearTimeout(held.current), []);

  async function undo(t: Task, toast: Toast) {
    const button = toast.primaryAction;
    toast.primaryAction = undefined;
    try {
      await call("set_status", { id: t.id, status: t.status });
      mark(t.id, false);
      toast.title = "Undone";
      await kern.reload();
    } catch (e) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't undo";
      toast.message = e instanceof Error ? e.message : String(e);
      toast.primaryAction = button;
    }
  }

  async function complete(t: Task, subtasks?: "complete") {
    // a second click on a ticked task does nothing
    if (!subtasks && ticked.current.has(t.id)) return;
    mark(t.id, true);
    const toast = await showToast({ style: Toast.Style.Animated, title: `Completing “${t.title}”` });
    try {
      await call("set_status", { id: t.id, status: "done", ...(subtasks ? { subtasks } : {}) });
    } catch (e) {
      mark(t.id, false);
      // open subtasks: Kern refuses and names them; ask, as the app does
      if (!subtasks && e instanceof KernError && /still open/.test(e.message)) {
        await toast.hide();
        const all = await confirmAlert({
          title: "Complete its subtasks too?",
          message: `${e.message.split(". Nothing changed")[0]}.\n\nTo keep them open, complete the task from your Today list.`,
          primaryAction: { title: "Complete All" },
        });
        if (all) await complete(t, "complete");
        return;
      }
      toast.style = Toast.Style.Failure;
      toast.title =
        e instanceof KernError ? "Kern said no" : e instanceof SignedOut ? "Signed out" : "Couldn't reach Kern";
      toast.message = e instanceof Error ? e.message : String(e);
      // it may have landed all the same, or the sign-in is gone: show what's true now
      void kern.reload();
      return;
    }
    toast.style = Toast.Style.Success;
    toast.title = `Completed “${t.title}”`;
    // as in the lists: no Undo once subtasks went with it, nor for a repeating task, whose next one is already made
    if (!subtasks && !t.rrule)
      toast.primaryAction = {
        title: "Undo",
        shortcut: { modifiers: ["cmd"], key: "z" },
        onAction: (shown) => void undo(t, shown),
      };
    reloadSoon();
  }

  const today = dayOf(new Date());
  return (
    <Widget.List isLoading={kern.isLoading} layout={Widget.List.Layout.Rows} actions={<CardActions kern={kern} />}>
      <Widget.EmptyState {...emptyState(kern, "Nothing left today")} />
      {kern.data?.slice(0, SHOWN).map((t) => {
        const done = ticked.current.has(t.id);
        return (
          <Widget.List.Item
            key={t.id}
            id={t.id}
            title={t.title}
            icon={{
              value: done
                ? { source: "kern-box-checked.svg", tintColor: Color.PrimaryText }
                : { source: "kern-box.svg", tintColor: Color.SecondaryText },
              tooltip: done ? "Completed" : "Complete Task",
            }}
            accessories={
              // red only for a deadline that has come, and nothing else: the card can't know how narrow it is
              t.deadline && t.deadline <= today
                ? [
                    {
                      icon: { source: Icon.Flag, tintColor: Color.Red },
                      tooltip: `Deadline: ${deadlineText(t.deadline, today)}`,
                    },
                  ]
                : undefined
            }
            actions={
              <ActionPanel>
                <Action title="Complete Task" icon={Icon.CheckCircle} onAction={() => complete(t)} />
                <Action.Open title="Open in Kern" icon={Icon.AppWindow} target={`task://open/${t.number ?? t.id}`} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
