import * as React from "react";
import * as Types from "@ui/types";
import { GetProblemDuration } from "@ui/components/accessory";
import { ActionOpenHistoryGraph } from "@ui/components/menu";
import { GetSeverityMeta } from "@ui/components/severity";
import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  LaunchType,
  Widget,
  launchCommand,
} from "@raycast/api";
import { useProblemsData, WidgetCardMaxItems } from "./useProblemsData";
import { UpdateWarningItem } from "./update-warning";

/* Open Problems Command */
const OpenProblems = async (): Promise<void> => {
  await launchCommand({
    name: "problems",
    type: LaunchType.UserInitiated,
  });
};

/* Widget.List.Item for a single problem */
function ProblemWidgetItem({
  item,
  zabbixServer,
}: {
  item: Types.DataProblemsView;
  zabbixServer?: Types.LocalStorageZabbixServer[];
}) {
  const hostName = item.hosts?.at(0)?.name ?? "";
  const problemName = item.lastEvent?.name ?? "";
  const id = `${item.server_uuid}:${item.triggerid}`;
  const meta = GetSeverityMeta(item.lastEvent?.severity ?? 0);

  /* Accessories: Message hint and Time, like the Problems command */
  const accessories = React.useMemo(() => {
    const output: Widget.Accessory[] = [];

    /* Messages */
    const messages = item.event_get_result?.acknowledges?.filter(
      (v) => v.message && v.message !== "",
    );
    if (messages?.length)
      output.push({
        icon: Icon.SpeechBubble,
        text: String(messages.length),
        tooltip: "Messages",
      });

    /* Time */
    if (item.lastEvent?.clock) {
      const date = new Date(item.lastEvent.clock * 1000);
      const currentDate = date.toLocaleDateString("en-US", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      });
      const currentTime = date.toLocaleTimeString("en-US");

      output.push({
        icon: Icon.Hourglass,
        text: {
          value: GetProblemDuration(item.lastEvent.clock),
          color: Color.Purple,
        },
        tooltip: `${currentDate} ${currentTime}`,
      });
    }

    return output;
  }, [item]);

  /* Event URL like the Problems command action */
  const eventUrl = React.useMemo(() => {
    const url = zabbixServer?.find((v) => v.uuid === item.server_uuid)?.url;
    if (!url || !item.lastEvent?.eventid) return;
    return url.replace(
      "api_jsonrpc.php",
      `tr_events.php?triggerid=${item.triggerid}&eventid=${item.lastEvent.eventid}`,
    );
  }, [zabbixServer, item]);

  return (
    <Widget.List.Item
      key={id}
      id={id}
      title={problemName}
      subtitle={hostName}
      icon={{
        value: { source: meta.icon, tintColor: meta.color },
        tooltip: meta.name,
      }}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action
            title="Open Problems"
            icon={Icon.AppWindowList}
            onAction={OpenProblems}
          />
          <Action.CopyToClipboard
            title="Copy Host Name"
            content={hostName}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action.CopyToClipboard
            title="Copy Problem Name"
            content={problemName}
            shortcut={Keyboard.Shortcut.Common.CopyName}
          />
          {eventUrl && (
            <Action.OpenInBrowser
              title="Open Event in Browser"
              url={eventUrl}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
          )}
          <ActionOpenHistoryGraph
            config={zabbixServer}
            uuid={item.server_uuid}
            items={item.items}
          />
        </ActionPanel>
      }
    />
  );
}

export default function ProblemsWidget(): React.JSX.Element {
  /* Hook: Problems Data (filtered and trimmed like the card shows them) */
  const {
    ZabbixServer,
    SelectedZabbixServer,
    Data,
    Errors,
    IsLoading,
    ReloadData,
  } = useProblemsData("list");

  /* Show Warning when some Servers failed but problems are retained */
  const ShowWarning = React.useMemo(() => {
    return !!Errors?.length && !!Data?.length;
  }, [Errors, Data]);

  /* Empty State text */
  const EmptyState = React.useMemo(() => {
    if (!ZabbixServer?.length)
      return {
        title: "No Zabbix Server",
        subtitle:
          "Add a Zabbix Server from the Problems command to see your problems",
      };
    if (!SelectedZabbixServer)
      return {
        title: "No Server Selected",
        subtitle: "Select a Zabbix Server in the Problems command",
      };
    if (Errors?.length && !Data?.length)
      return {
        title: "Couldn't Load Problems",
        subtitle: `${Errors[0]!.name}: ${Errors[0]!.reason}`,
      };
    return {
      title: "Current Problems: 0",
      subtitle: "Enjoy the peace and quiet while it lasts! 🤫",
    };
  }, [ZabbixServer, SelectedZabbixServer, Errors, Data]);

  return (
    <Widget.List
      isLoading={IsLoading}
      layout={Widget.List.Layout.Tiles}
      actions={
        <ActionPanel>
          <Action
            title="Open Problems"
            icon={Icon.AppWindowList}
            onAction={OpenProblems}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={ReloadData}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={EmptyState.title}
        subtitle={EmptyState.subtitle}
      />
      {ShowWarning && Errors !== undefined && (
        <UpdateWarningItem errors={Errors} />
      )}
      {Data?.slice(
        0,
        ShowWarning ? WidgetCardMaxItems - 1 : WidgetCardMaxItems,
      ).map((item) => (
        <ProblemWidgetItem
          key={`${item.server_uuid}:${item.triggerid}`}
          item={item}
          zabbixServer={ZabbixServer}
        />
      ))}
    </Widget.List>
  );
}
