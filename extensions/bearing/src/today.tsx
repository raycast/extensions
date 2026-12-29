import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { act, allDay, at, call, clock, day, key, read, run, Slot, Task, tint, Today as Day, until } from "./bearing";

const ranges = [
  { value: "1", title: "Today" },
  { value: "2", title: "Today and Tomorrow" },
  { value: "7", title: "Next 7 Days" },
];

export default function Today() {
  const [days, setDays] = useState("1");
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(
    async (n: string) =>
      n === "1"
        ? read<Day>("get_today")
        : { ...(await read<Day>("get_today")), schedule: await read<Slot[]>("get_schedule", { days: Number(n) }) },
    [days],
    { keepPreviousData: true },
  );

  const now = Date.now();
  const slots = data?.schedule ?? [];
  const byDay = new Map<string, Slot[]>();
  for (const s of slots) byDay.set(s.start.slice(0, 10), [...(byDay.get(s.start.slice(0, 10)) ?? []), s]);
  const focus = data?.focus;
  const freeMs = () => {
    // Time left today that no block or event covers.
    const end = new Date().setHours(22, 0, 0, 0);
    let free = 0;
    let t = now;
    for (const s of slots.filter((s) => !allDay(s) && s.start.startsWith(key(new Date())))) {
      const a = +at(s.start),
        b = +at(s.end);
      if (b <= t) continue;
      if (a > t) free += Math.max(0, Math.min(a, end) - t);
      t = Math.max(t, b);
    }
    return free + Math.max(0, end - t);
  };

  const common = (
    <ActionPanel.Section>
      <Action.Open
        title="Open Bearing"
        target="bearing://today"
        icon={Icon.AppWindow}
        shortcut={Keyboard.Shortcut.Common.Open}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </ActionPanel.Section>
  );

  const slotItem = (s: Slot, i: number) => {
    const a = +at(s.start),
      b = +at(s.end);
    const past = b <= now,
      current = !allDay(s) && a <= now && !past;
    return (
      <List.Item
        key={s.id ?? `${s.start}-${i}`}
        title={s.title}
        icon={{
          source: s.kind === "event" ? Icon.Calendar : Icon.Clock,
          tintColor: past
            ? Color.SecondaryText
            : current
              ? Color.Green
              : s.kind === "event"
                ? Color.Purple
                : Color.Blue,
        }}
        accessories={[
          ...(current ? [{ tag: { value: `${until(b - now)} left`, color: Color.Green } }] : []),
          ...(!past && !current && !allDay(s) && a - now < 3 * 3_600_000
            ? [{ text: { value: `in ${until(a - now)}`, color: Color.Orange } }]
            : []),
          { text: allDay(s) ? "All day" : `${clock(s.start)} – ${clock(s.end)}` },
        ]}
        actions={
          <ActionPanel>
            <Action
              title="Start Focus on This"
              icon={Icon.Play}
              onAction={() => run("Couldn't start focus", () => call("start_focus", { title: s.title }), true)}
            />
            {s.kind === "block" && s.id && (
              <Action
                title="Delete Time Block"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={async () => {
                  if (
                    !(await confirmAlert({
                      title: `Delete the “${s.title}” block?`,
                      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                    }))
                  )
                    return;
                  act(
                    "Deleting",
                    () =>
                      mutate(call("delete_block", { id: s.id }), {
                        optimisticUpdate: (d) => d && { ...d, schedule: d.schedule.filter((x) => x.id !== s.id) },
                      }),
                    "Block deleted",
                  );
                }}
              />
            )}
            {common}
          </ActionPanel>
        }
      />
    );
  };

  const taskItem = (t: Task) => (
    <List.Item
      key={t.id}
      title={t.title}
      subtitle={t.area}
      icon={{ source: Icon.Circle, tintColor: tint(t.priority) }}
      accessories={[
        t.due && t.due < (data?.today ?? "")
          ? { tag: { value: "Overdue", color: Color.Red } }
          : { text: t.time ? `Due ${clock(`${t.due} ${t.time}`)}` : "Due today" },
      ]}
      actions={
        <ActionPanel>
          <Action
            title="Complete"
            icon={Icon.CheckCircle}
            onAction={() =>
              act(
                "Completing",
                () =>
                  mutate(call("complete_task", { id: t.id }), {
                    optimisticUpdate: (d) => d && { ...d, due: d.due.filter((x) => x.id !== t.id) },
                  }),
                `Completed ${t.title}`,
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
            onAction={() => act("Finding a slot", () => mutate(call("time_block", { id: t.id })), "Time blocked")}
          />
          {common}
        </ActionPanel>
      }
    />
  );

  const label = (d: string) =>
    d === data?.today
      ? "Today"
      : day(d).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search your day"
      searchBarAccessory={
        <List.Dropdown tooltip="Days" value={days} onChange={setDays}>
          {ranges.map((r) => (
            <List.Dropdown.Item key={r.value} {...r} />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={error ? Icon.ExclamationMark : Icon.Sun}
        title={error ? "Couldn't reach Bearing" : "Nothing planned"}
        description={error?.message ?? "Your day is open."}
        actions={
          <ActionPanel>
            {error ? <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} /> : common}
          </ActionPanel>
        }
      />
      {focus?.active && (
        <List.Section title="Focus">
          <List.Item
            title={focus.title || "Focus session"}
            icon={{ source: Icon.BullsEye, tintColor: Color.Green }}
            subtitle={focus.paused ? "Paused" : focus.rest ? "On a break" : undefined}
            accessories={[
              { text: `${focus.focused_minutes} min focused` },
              ...(focus.phase_left_minutes > 0
                ? [{ tag: { value: `${focus.phase_left_minutes} min left`, color: Color.Green } }]
                : []),
            ]}
            actions={
              <ActionPanel>
                <Action
                  title="Stop Focus"
                  icon={Icon.Stop}
                  onAction={() => act("Stopping", () => mutate(call("stop_focus")), "Focus ended")}
                />
                {common}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {[...byDay].map(([d, l]) => (
        <List.Section
          key={d}
          title={label(d)}
          subtitle={d === data?.today && days === "1" ? `${until(freeMs())} free` : `${l.length}`}
        >
          {l.map(slotItem)}
        </List.Section>
      ))}
      {!!data?.due.length && (
        <List.Section title="Due" subtitle={String(data.due.length)}>
          {data.due.map(taskItem)}
        </List.Section>
      )}
    </List>
  );
}
