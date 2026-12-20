import { Color, Icon, launchCommand, LaunchType, MenuBarExtra, open, Keyboard, showHUD } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { allDay, at, clock, completeTask, quietToday, startFocus, stopFocus, tint, until } from "./bearing";

const short = (s: string, n = 22) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
// The menu bar reports with a HUD, never a toast. Changes run in their own commands, which report for themselves.
const menu = (work: () => Promise<unknown>) =>
  work().catch((e) => showHUD(`Bearing: ${e instanceof Error ? e.message : String(e)}`));
const view = (name: string) => menu(() => launchCommand({ name, type: LaunchType.UserInitiated }));
const app = (page: string) => menu(() => open(`bearing://${page}`));

export default function Overview() {
  const { data, isLoading, error } = useCachedPromise(quietToday, [], {
    keepPreviousData: true,
    onError: () => undefined, // shown in the menu instead
  });
  const now = Date.now();
  const left = (data?.schedule ?? []).filter((s) => !allDay(s) && +at(s.end) > now);
  const current = left.find((s) => +at(s.start) <= now);
  const next = left.find((s) => +at(s.start) > now);
  const focus = data?.focus.active ? data.focus : undefined;

  // The menu bar title: what you're doing now, else what's next, else nothing but the icon.
  const title = focus
    ? `${short(focus.title || "Focus")}${focus.phase_left_minutes > 0 ? ` · ${focus.phase_left_minutes}m` : ""}`
    : current
      ? `${short(current.title)} · ${until(+at(current.end) - now)} left`
      : next && +at(next.start) - now < 2 * 3_600_000
        ? `${short(next.title)} in ${until(+at(next.start) - now)}`
        : undefined;

  return (
    <MenuBarExtra
      icon={{ source: focus ? Icon.BullsEye : Icon.Compass, tintColor: focus ? Color.Green : undefined }}
      title={title}
      tooltip="Bearing"
      isLoading={isLoading}
    >
      {data === null && (
        <MenuBarExtra.Item title="Sign in to Bearing…" icon={Icon.Key} onAction={() => view("today")} />
      )}
      {error && !data && (
        <MenuBarExtra.Item
          title="Couldn't reach Bearing"
          subtitle={error.message}
          icon={Icon.ExclamationMark}
          onAction={() => app("today")}
        />
      )}

      {data && (
        <MenuBarExtra.Section title="Focus">
          {focus ? (
            <>
              <MenuBarExtra.Item
                title={focus.title || "Focus session"}
                subtitle={`${focus.focused_minutes} min focused${focus.paused ? " · paused" : ""}`}
                icon={{ source: Icon.BullsEye, tintColor: Color.Green }}
                onAction={() => app("focus")}
              />
              <MenuBarExtra.Item title="Stop Focus" icon={Icon.Stop} onAction={() => menu(stopFocus)} />
            </>
          ) : (
            <MenuBarExtra.Item
              title={current ? `Focus on ${short(current.title, 30)}` : "Start Focus"}
              icon={Icon.Play}
              onAction={() => menu(() => startFocus(current?.title))}
            />
          )}
        </MenuBarExtra.Section>
      )}

      {data && (
        <MenuBarExtra.Section title={left.length ? "Rest of Today" : "Today is clear"}>
          {left.slice(0, 8).map((s, i) => (
            <MenuBarExtra.Item
              key={s.id ?? i}
              title={s.title}
              subtitle={s === current ? `now · until ${clock(s.end)}` : clock(s.start)}
              icon={{
                source: s.kind === "event" ? Icon.Calendar : Icon.Clock,
                tintColor: s === current ? Color.Green : undefined,
              }}
              onAction={() => view("today")}
            />
          ))}
        </MenuBarExtra.Section>
      )}

      {!!data?.due.length && (
        <MenuBarExtra.Section title={`Due · click to complete`}>
          {data.due.slice(0, 8).map((t) => (
            <MenuBarExtra.Item
              key={t.id}
              title={t.title}
              subtitle={t.due && t.due < data.today ? "overdue" : undefined}
              icon={{ source: Icon.Circle, tintColor: tint(t.priority) }}
              tooltip="Click to complete · ⌥-click to open Tasks"
              onAction={(e) => (e.type === "left-click" ? menu(() => completeTask(t)) : view("tasks"))}
              alternate={
                <MenuBarExtra.Item
                  title={`Open “${short(t.title, 30)}” in Tasks`}
                  icon={Icon.List}
                  onAction={() => view("tasks")}
                />
              }
            />
          ))}
          {data.due.length > 8 && (
            <MenuBarExtra.Item title={`${data.due.length - 8} more…`} onAction={() => view("tasks")} />
          )}
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="New Task…"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => view("new-task")}
        />
        <MenuBarExtra.Item
          title="Today"
          icon={Icon.Sun}
          shortcut={{ modifiers: ["cmd"], key: "t" }}
          onAction={() => view("today")}
        />
        <MenuBarExtra.Item
          title="Tasks"
          icon={Icon.List}
          shortcut={{ modifiers: ["cmd"], key: "l" }}
          onAction={() => view("tasks")}
        />
        <MenuBarExtra.Item
          title="Open Bearing"
          icon={Icon.AppWindow}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => app("today")}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
