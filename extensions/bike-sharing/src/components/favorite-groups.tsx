import { Action, ActionPanel, Alert, confirmAlert, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import {
  addStationToGroup,
  createFavoriteGroup,
  deleteFavoriteGroup,
  FavoriteGroup,
  listFavoriteGroups,
  removeStationFromGroup,
  updateFavoriteGroup,
} from "../favorites";
import { GroupForm } from "./forms";

interface GroupsProps {
  networkId: string;
  /** Runs after each change, so the list behind this one can read the groups again. */
  onChanged: () => Promise<void>;
}

/** A submenu where one action adds the station to a group or removes it. */
export function FavoriteGroupsSubmenu({
  stationId,
  stationName,
  groups,
  networkId,
  onChanged,
}: GroupsProps & { stationId: string; stationName: string; groups: FavoriteGroup[] }) {
  async function toggle(group: FavoriteGroup, isMember: boolean) {
    if (isMember) await removeStationFromGroup(networkId, group.id, stationId);
    else await addStationToGroup(networkId, group.id, stationId);
    await onChanged();
    await showToast({
      style: Toast.Style.Success,
      title: isMember ? `Removed from ${group.name}` : `Added to ${group.name}`,
      message: stationName,
    });
  }

  return (
    <ActionPanel.Submenu title="Favorite Groups…" icon={Icon.Star} shortcut={{ modifiers: ["cmd"], key: "f" }}>
      {groups.map((group) => {
        const isMember = group.stationIds.includes(stationId);
        return (
          <Action
            key={group.id}
            title={`${group.icon ?? "⭐"} ${group.name}`}
            icon={isMember ? Icon.CheckCircle : Icon.Circle}
            onAction={() => toggle(group, isMember)}
          />
        );
      })}
      <Action.Push
        title="New Group…"
        icon={Icon.Plus}
        target={
          <GroupForm
            onSubmit={async ({ name, icon }) => {
              const group = await createFavoriteGroup(networkId, name, icon);
              await toggle(group, false);
            }}
          />
        }
      />
    </ActionPanel.Submenu>
  );
}

export function ManageGroupsList({ networkId, onChanged }: GroupsProps) {
  const { data: groups = [], isLoading, revalidate } = useCachedPromise(listFavoriteGroups, [networkId]);

  async function reload() {
    await revalidate();
    await onChanged();
  }

  async function remove(group: FavoriteGroup) {
    const count = group.stationIds.length;
    const confirmed = await confirmAlert({
      title: `Delete "${group.name}"?`,
      message: `The group has ${count} ${count === 1 ? "station" : "stations"}. You cannot undo this.`,
      icon: Icon.Trash,
      primaryAction: { title: "Delete Group", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await deleteFavoriteGroup(networkId, group.id);
    await reload();
    await showToast({ style: Toast.Style.Success, title: "Group Deleted", message: group.name });
  }

  const newGroupAction = (
    <Action.Push
      title="New Group…"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={
        <GroupForm
          onSubmit={async ({ name, icon }) => {
            await createFavoriteGroup(networkId, name, icon);
            await reload();
          }}
        />
      }
    />
  );

  return (
    <List isLoading={isLoading} navigationTitle="Favorite Groups" searchBarPlaceholder="Search groups">
      <List.EmptyView
        icon={Icon.Star}
        title={isLoading ? "Loading Groups…" : "No Favorite Groups"}
        description={isLoading ? undefined : "Create a group to keep your stations together."}
        actions={<ActionPanel>{newGroupAction}</ActionPanel>}
      />
      {groups.map((group) => (
        <List.Item
          key={group.id}
          id={group.id}
          icon={group.icon ?? "⭐"}
          title={group.name}
          accessories={[
            { text: `${group.stationIds.length} ${group.stationIds.length === 1 ? "station" : "stations"}` },
          ]}
          actions={
            <ActionPanel>
              <Action.Push
                title="Edit Group…"
                icon={Icon.Pencil}
                target={
                  <GroupForm
                    group={group}
                    onSubmit={async (values) => {
                      await updateFavoriteGroup(networkId, group.id, values);
                      await reload();
                    }}
                  />
                }
              />
              {newGroupAction}
              <Action
                title="Delete Group"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => remove(group)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
