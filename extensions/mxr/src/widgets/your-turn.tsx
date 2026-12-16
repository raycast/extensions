import { Color, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { when } from "../components/time";
import { showInNow, useNowCard } from "./now-card";

const labels = {
  owed: "Reply",
  due: "Follow up",
  people_new: "New sender",
  waiting: "Waiting",
};

export default function YourTurn() {
  const { showNames } = getPreferenceValues<Preferences.Widgets.YourTurn>();
  const { now, isLoading, actions, empty } = useNowCard("messages", "No one waiting");

  return (
    <Widget.List layout="rows" isLoading={isLoading} actions={actions}>
      {empty}
      {now?.people.rows.map(({ row }) => (
        <Widget.List.Item
          key={row.thread_id}
          id={row.thread_id}
          icon={{
            source: Icon.Reply,
            tintColor: row.overdue ? Color.Orange : Color.Blue,
          }}
          title={(showNames && row.counterparty_name?.trim()) || labels[row.lane]}
          subtitle={when(row.since)}
          actions={showInNow(row.thread_id)}
        />
      ))}
    </Widget.List>
  );
}
