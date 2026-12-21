import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useSoundBar } from "../lib/live";
import { tint } from "../lib/look";
import { SWITCHES } from "../lib/switches";
import { Status } from "../lib/types";
import { RetryAction, actor, emptyFor, show } from "../lib/widget";

/** Night mode and SoundBar's other switches, each on or off with a click. */
export default function SoundSettingsWidget() {
  const { data, error, isLoading, revalidate } = useSoundBar<Status>(["status"], 5_000);
  const act = actor(revalidate);
  const empty = (!data && emptyFor(error)) || { title: "No settings to show", subtitle: "SoundBar is starting up" };
  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Show Sound Settings" icon={Icon.Gear} onAction={show("settings")} />
          <RetryAction onRetry={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {data &&
        SWITCHES.map((item) => {
          const on = data.switches[item.key];
          return (
            <Widget.List.Item
              key={item.key}
              id={item.key}
              title={item.title}
              icon={{
                value: { source: item.icon, tintColor: on ? tint() : Color.SecondaryText },
                tooltip: item.text,
              }}
              accessories={[{ text: { value: on ? "On" : "Off", color: on ? tint() : Color.SecondaryText } }]}
              actions={
                <ActionPanel>
                  <Action
                    title={on ? `Turn ${item.title} Off` : `Turn ${item.title} On`}
                    icon={on ? Icon.XMarkCircle : Icon.CheckCircle}
                    onAction={() => act([item.word, on ? "off" : "on"])}
                  />
                  <Action title="Show Sound Settings" icon={Icon.Gear} onAction={show("settings")} />
                </ActionPanel>
              }
            />
          );
        })}
    </Widget.List>
  );
}
