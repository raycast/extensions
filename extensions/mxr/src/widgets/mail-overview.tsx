import { ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { openMode, useNowCard } from "./now-card";

export default function MailOverview() {
  const { now, isLoading, actions, empty } = useNowCard("now", "No mail to review");
  const sorting = now && !now.first_run.complete;
  const counts = [
    {
      mode: "messages",
      title: "Your turn",
      icon: { source: Icon.Reply, tintColor: Color.Blue },
      total: now?.people.total ?? 0,
    },
    {
      mode: "todo",
      title: "Due soon",
      icon: { source: Icon.Calendar, tintColor: Color.Green },
      total: now?.due_soon.total ?? 0,
    },
    {
      mode: "updates",
      title: "Notices",
      icon: { source: Icon.Bell, tintColor: Color.Purple },
      total: now?.updates?.message_count ?? 0,
    },
  ] as const;

  return (
    <Widget.List layout="rows" isLoading={isLoading} actions={actions}>
      {empty}
      {counts.some(({ total }) => total > 0) &&
        counts.map(({ mode, title, icon, total }) => (
          <Widget.List.Item
            key={mode}
            id={mode}
            title={title}
            icon={icon}
            accessories={[{ text: sorting && total === 0 ? "Sorting" : total.toLocaleString() }]}
            actions={<ActionPanel>{openMode(mode)}</ActionPanel>}
          />
        ))}
    </Widget.List>
  );
}
