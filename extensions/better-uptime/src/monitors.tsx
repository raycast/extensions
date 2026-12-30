import { Action, ActionPanel, Color, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useState } from "react";
import { ActionDeleteMonitor, ActionOpenInBetterStack, ActionToggleMonitorPause, getMonitorName } from "./actions";
import AddMonitorCommand from "./add-monitor";
import { monitorTypeTitles, statusMap, statusOrder } from "./constants";
import { formatDuration, isHttpUrl } from "./format";
import { groupItems, sortByStatus } from "./groups";
import { MutateMonitors, useMonitorGroups, useMonitors } from "./hooks";
import { MonitorItem } from "./interface";
import { hasSeveralTeams } from "./team";
import { formatDateTime, getErrorMessage, ucfirst } from "./utils";

export default function MonitorsCommand() {
  const { data: monitors = [], isLoading: isLoadingMonitors, error, mutate, revalidate } = useMonitors();
  const { data: groups, isLoading: isLoadingGroups } = useMonitorGroups();
  const [status, setStatus] = useState("all");
  // With all teams selected, each monitor says which team it belongs to
  const showTeam = hasSeveralTeams(monitors);

  const visibleMonitors = monitors.filter((monitor) => status === "all" || monitor.attributes.status === status);
  const sections = groupItems(
    sortByStatus(visibleMonitors, (monitor) => monitor.attributes.status, getMonitorName),
    (monitor) => monitor.attributes.monitor_group_id,
    groups,
  );

  return (
    <List
      isShowingDetail={visibleMonitors.length > 0}
      isLoading={isLoadingMonitors || isLoadingGroups}
      searchBarPlaceholder="Search monitors by name, URL or type"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by Status" onChange={setStatus}>
          <List.Dropdown.Item title="All Monitors" value="all" />
          <List.Dropdown.Section>
            {statusOrder.map((value) => (
              <List.Dropdown.Item key={value} title={ucfirst(value)} value={value} icon={statusMap[value]} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
      actions={
        <ActionPanel>
          <ListActions onChanged={revalidate} />
        </ActionPanel>
      }
    >
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Couldn't Load Monitors"
          description={getErrorMessage(error)}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Globe}
          title={status === "all" ? "No Monitors" : `No ${ucfirst(status)} Monitors`}
          description={status === "all" ? "Press Enter to add your first monitor." : "Try another status."}
        />
      )}

      {sections.map((section) => (
        <List.Section
          key={section.id}
          title={section.title}
          subtitle={section.title ? String(section.items.length) : undefined}
        >
          {section.items.map((item) => (
            <Monitor key={item.id} item={item} mutate={mutate} onChanged={revalidate} showTeam={showTeam} />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

function ListActions({ onChanged }: { onChanged: () => void }) {
  const { push, pop } = useNavigation();

  return (
    <>
      <Action
        title="Add Monitor"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        onAction={() =>
          push(
            <AddMonitorCommand
              onCreated={() => {
                onChanged();
                pop();
              }}
            />,
          )
        }
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onChanged}
      />
    </>
  );
}

function Monitor({
  item,
  mutate,
  onChanged,
  showTeam,
}: {
  item: MonitorItem;
  mutate: MutateMonitors;
  onChanged: () => void;
  showTeam: boolean;
}) {
  const { attributes } = item;
  const type = monitorTypeTitles[attributes.monitor_type] ?? ucfirst(attributes.monitor_type);
  const isHttp = isHttpUrl(attributes.url);
  const notifications = [
    attributes.call && "Call",
    attributes.sms && "SMS",
    attributes.email && "Email",
    attributes.push && "Push",
  ].filter((channel): channel is string => !!channel);

  return (
    <List.Item
      icon={statusMap[attributes.status] ?? statusMap.pending}
      title={getMonitorName(item)}
      keywords={[attributes.url ?? "", attributes.status, type]}
      detail={
        <List.Item.Detail
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.TagList title="Status">
                <List.Item.Detail.Metadata.TagList.Item
                  text={ucfirst(attributes.status)}
                  color={(statusMap[attributes.status] ?? statusMap.pending).tintColor}
                />
              </List.Item.Detail.Metadata.TagList>
              {showTeam && attributes.team_name && (
                <List.Item.Detail.Metadata.Label title="Team" text={attributes.team_name} />
              )}
              <List.Item.Detail.Metadata.Label title="Type" text={type} />

              {attributes.url &&
                (isHttp ? (
                  <List.Item.Detail.Metadata.Link title="URL" text={attributes.url} target={attributes.url} />
                ) : (
                  <List.Item.Detail.Metadata.Label title="Host" text={attributes.url} />
                ))}
              {attributes.port && <List.Item.Detail.Metadata.Label title="Port" text={attributes.port} />}
              {isHttp && attributes.http_method && (
                <List.Item.Detail.Metadata.Label title="HTTP Method" text={attributes.http_method.toUpperCase()} />
              )}
              {attributes.required_keyword && (
                <List.Item.Detail.Metadata.Label title="Keyword" text={attributes.required_keyword} />
              )}
              {!!attributes.expected_status_codes?.length && (
                <List.Item.Detail.Metadata.Label
                  title="Expected Status Codes"
                  text={attributes.expected_status_codes.join(", ")}
                />
              )}

              <List.Item.Detail.Metadata.Separator />

              <List.Item.Detail.Metadata.Label
                title="Check Frequency"
                text={`Every ${formatDuration(attributes.check_frequency)}`}
              />
              <List.Item.Detail.Metadata.Label title="Last Checked" text={formatDateTime(attributes.last_checked_at)} />
              {attributes.paused_at && (
                <List.Item.Detail.Metadata.Label title="Paused" text={formatDateTime(attributes.paused_at)} />
              )}

              {!!attributes.regions?.length && (
                <List.Item.Detail.Metadata.TagList title="Regions">
                  {attributes.regions.map((region) => (
                    <List.Item.Detail.Metadata.TagList.Item key={region} text={region.toUpperCase()} />
                  ))}
                </List.Item.Detail.Metadata.TagList>
              )}

              <List.Item.Detail.Metadata.TagList title="Notifications">
                {notifications.length > 0 ? (
                  notifications.map((channel) => (
                    <List.Item.Detail.Metadata.TagList.Item key={channel} text={channel} />
                  ))
                ) : (
                  <List.Item.Detail.Metadata.TagList.Item text="None" />
                )}
              </List.Item.Detail.Metadata.TagList>

              <List.Item.Detail.Metadata.Separator />

              <List.Item.Detail.Metadata.Label title="ID" text={item.id} />
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {isHttp && attributes.url && <Action.OpenInBrowser title="Open URL in Browser" url={attributes.url} />}
            <ActionOpenInBetterStack resource="monitors" item={item} />
            {attributes.url && (
              <Action.CopyToClipboard
                title={isHttp ? "Copy URL" : "Copy Host"}
                content={attributes.url}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            )}
            <Action.CopyToClipboard title="Copy Monitor ID" content={item.id} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <ActionToggleMonitorPause item={item} mutate={mutate} />
            <ListActions onChanged={onChanged} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <ActionDeleteMonitor item={item} mutate={mutate} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
