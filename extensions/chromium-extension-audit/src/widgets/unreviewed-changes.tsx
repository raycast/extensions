import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useStoredAudit } from "../components/use-stored-audit";
import { browserFromProfileKey } from "../lib/browsers/registry";
import { unreviewed } from "../lib/model";

const open = (extensionKey?: string) =>
  launchCommand({
    name: "browser-extensions",
    type: LaunchType.UserInitiated,
    context: extensionKey ? { extensionKey } : undefined,
  });

export default function UnreviewedChanges() {
  const audit = useStoredAudit();
  const events = unreviewed(audit.state?.events ?? []).sort(
    (a, b) =>
      Number(b.attention === "Review now") - Number(a.attention === "Review now") ||
      Date.parse(b.at) - Date.parse(a.at),
  );
  return (
    <Widget.List
      layout="rows"
      isLoading={audit.isLoading}
      actions={
        <ActionPanel>
          <Action title="Open Browser Extensions" icon={Icon.List} onAction={() => open()} />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={audit.reload} />
        </ActionPanel>
      }
    >
      {events.slice(0, 12).map((event) => (
        <Widget.List.Item
          key={event.id}
          id={event.id}
          title={event.title}
          subtitle={event.extensionName}
          icon={{
            value: {
              source: event.attention === "Review now" ? Icon.Warning : Icon.Dot,
              tintColor: event.attention === "Review now" ? Color.Orange : Color.Blue,
            },
            tooltip: event.attention,
          }}
          accessories={[{ text: browserFromProfileKey(event.profileKey), tooltip: event.profileName }]}
          actions={
            <ActionPanel>
              <Action title="Review in Browser Extensions" icon={Icon.Eye} onAction={() => open(event.extensionKey)} />
              <Action title="Reload" icon={Icon.ArrowClockwise} onAction={audit.reload} />
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState {...(audit.empty ?? { title: "No unreviewed changes" })} />
    </Widget.List>
  );
}
