import { Action, ActionPanel, Color, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useState } from "react";
import { ActionDeleteHeartbeat, ActionOpenInBetterStack, ActionToggleHeartbeatPause } from "./actions";
import AddHeartbeatCommand from "./add-heartbeat";
import { statusMap, statusOrder } from "./constants";
import { formatDuration } from "./format";
import { groupItems, sortByStatus } from "./groups";
import { MutateHeartbeats, useHeartbeatGroups, useHeartbeats } from "./hooks";
import { HeartbeatItem } from "./interface";
import { hasSeveralTeams } from "./team";
import { formatDateTime, getErrorMessage, ucfirst } from "./utils";

export default function HeartbeatsCommand() {
  const { data: heartbeats = [], isLoading: isLoadingHeartbeats, error, mutate, revalidate } = useHeartbeats();
  const { data: groups, isLoading: isLoadingGroups } = useHeartbeatGroups();
  const [status, setStatus] = useState("all");
  // With all teams selected, each heartbeat says which team it belongs to
  const showTeam = hasSeveralTeams(heartbeats);

  const visibleHeartbeats = heartbeats.filter(
    (heartbeat) => status === "all" || heartbeat.attributes.status === status,
  );
  const sections = groupItems(
    sortByStatus(
      visibleHeartbeats,
      (heartbeat) => heartbeat.attributes.status,
      (heartbeat) => heartbeat.attributes.name,
    ),
    (heartbeat) => heartbeat.attributes.heartbeat_group_id,
    groups,
  );

  return (
    <List
      isShowingDetail={visibleHeartbeats.length > 0}
      isLoading={isLoadingHeartbeats || isLoadingGroups}
      searchBarPlaceholder="Search heartbeats"
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by Status" onChange={setStatus}>
          <List.Dropdown.Item title="All Heartbeats" value="all" />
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
          title="Couldn't Load Heartbeats"
          description={getErrorMessage(error)}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Heartbeat}
          title={status === "all" ? "No Heartbeats" : `No ${ucfirst(status)} Heartbeats`}
          description={status === "all" ? "Press Enter to add your first heartbeat." : "Try another status."}
        />
      )}

      {sections.map((section) => (
        <List.Section
          key={section.id}
          title={section.title}
          subtitle={section.title ? String(section.items.length) : undefined}
        >
          {section.items.map((item) => (
            <Heartbeat key={item.id} item={item} mutate={mutate} onChanged={revalidate} showTeam={showTeam} />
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
        title="Add Heartbeat"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        onAction={() =>
          push(
            <AddHeartbeatCommand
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

function Heartbeat({
  item,
  mutate,
  onChanged,
  showTeam,
}: {
  item: HeartbeatItem;
  mutate: MutateHeartbeats;
  onChanged: () => void;
  showTeam: boolean;
}) {
  const { attributes } = item;
  const notifications = [
    attributes.call && "Call",
    attributes.sms && "SMS",
    attributes.email && "Email",
    attributes.push && "Push",
  ].filter((channel): channel is string => !!channel);

  return (
    <List.Item
      icon={statusMap[attributes.status] ?? statusMap.pending}
      title={attributes.name}
      keywords={[attributes.status]}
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
              <List.Item.Detail.Metadata.Label title="Expected Every" text={formatDuration(attributes.period)} />
              <List.Item.Detail.Metadata.Label title="Grace Period" text={formatDuration(attributes.grace)} />
              {attributes.paused_at && (
                <List.Item.Detail.Metadata.Label title="Paused" text={formatDateTime(attributes.paused_at)} />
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
            {/* Opening the URL would send a heartbeat, so it can only be copied */}
            <Action.CopyToClipboard title="Copy Heartbeat URL" content={attributes.url} />
            <ActionOpenInBetterStack resource="heartbeats" item={item} />
            <Action.CopyToClipboard title="Copy Heartbeat ID" content={item.id} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <ActionToggleHeartbeatPause item={item} mutate={mutate} />
            <ListActions onChanged={onChanged} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <ActionDeleteHeartbeat item={item} mutate={mutate} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
