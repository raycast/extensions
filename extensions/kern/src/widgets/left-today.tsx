// The Left Today widget: the Kern mark as today's gauge, as on the iPhone's Lock Screen and in the Mac's menu bar. The ring
// fills with what's done out of done plus left, its core stays, and the number stands beside it, where Raycast puts it.
import { Color, Widget } from "@raycast/api";

import { CardActions, emptyState, useKern } from "../components/widget";
import { call } from "../kern";
import { type Task, dayOf } from "../model";

/** Counted as the apps count (TaskCore's `todayCount` and `doneTodayCount`): left = every open task in Today, a subtask
 *  too; done = finished today and due by today, so a task that was never in Today doesn't count. */
async function day(): Promise<{ left: number; done: number }> {
  const today = dayOf(new Date());
  const [open, finished] = await Promise.all([
    call<Task[]>("list_tasks", { view: "today", limit: 500 }),
    call<Task[]>("search_tasks", { status: ["done"], completed_from: today, completed_to: today, limit: 500 }),
  ]);
  const due = (d?: string) => d !== undefined && d <= today;
  return { left: open.length, done: finished.filter((t) => due(t.when) || due(t.deadline)).length };
}

export default function LeftTodayWidget() {
  const kern = useKern("left-today", day);
  const { left, done } = kern.data ?? { left: 0, done: 0 };
  const all = left + done;
  return (
    <Widget.Gauges isLoading={kern.isLoading} actions={<CardActions kern={kern} />}>
      <Widget.EmptyState {...emptyState(kern, "Nothing planned today")} />
      {all > 0 && (
        <Widget.Gauges.Item
          title="Left Today"
          icon={{ source: "kern-core.svg", tintColor: Color.Yellow }}
          value={left ? String(left) : "Done"}
          subtitle={left ? "left today" : "for today"}
          fraction={done / all}
          color={Color.Yellow}
          isStale={kern.error !== undefined}
          tooltip={`${done} of ${all} done today`}
        />
      )}
    </Widget.Gauges>
  );
}
