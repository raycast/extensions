import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { safely, useDay } from "../day";
import { at, clock, startFocus } from "../bearing";

/** The rest of today's blocks and events. */
export default function TodaySchedule() {
  const { isLoading, empty, actions, now, left } = useDay();
  return (
    <Widget.List isLoading={isLoading} actions={actions} layout={Widget.List.Layout.Rows}>
      <Widget.EmptyState {...(empty ?? { title: "Nothing Left Today", subtitle: "Your evening is open" })} />
      {left.slice(0, 12).map((s, i) => {
        const current = +at(s.start) <= now;
        return (
          <Widget.List.Item
            key={s.id ?? `${s.start}-${i}`}
            id={s.id ?? `${s.start}-${s.title}`}
            title={s.title}
            icon={{
              source: s.kind === "event" ? Icon.Calendar : Icon.Clock,
              tintColor: current ? Color.Green : s.kind === "event" ? Color.Purple : Color.Blue,
            }}
            accessories={[{ text: current ? { value: "Now", color: Color.Green } : clock(s.start) }]}
            actions={
              <ActionPanel>
                <Action
                  title="Focus on This"
                  icon={Icon.Play}
                  onAction={safely(() => startFocus(s.title), "Couldn't start focus")}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
