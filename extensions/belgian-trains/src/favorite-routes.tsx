import { Action, ActionPanel, Icon, Keyboard, launchCommand, LaunchType, List } from "@raycast/api";
import { PlannerAction } from "./components/common";
import { ConnectionList } from "./components/connection-list";
import { AddRoute, confirmRemove, ManageRoutes, useStationNames } from "./components/route-management";
import { reverseRoute, routeKey } from "./lib/favorites";
import { useFavorites } from "./lib/hooks";

export default function Command() {
  const favorites = useFavorites();
  const { named } = useStationNames();

  const addAction = <Action.Push title="Add Route" icon={Icon.Plus} target={<AddRoute />} />;

  const searchAction = (
    <Action
      title="Search Next Trains"
      icon={Icon.MagnifyingGlass}
      shortcut={Keyboard.Shortcut.Common.New}
      onAction={() => launchCommand({ name: "next-trains", type: LaunchType.UserInitiated })}
    />
  );

  return (
    <List isLoading={!favorites.routes} searchBarPlaceholder="Search favorite routes">
      {favorites.error ? (
        <List.EmptyView icon={Icon.Warning} title="Could Not Read Favorites" description={String(favorites.error)} />
      ) : (
        <List.EmptyView icon={Icon.Star} title="No Matching Routes" actions={<ActionPanel>{addAction}</ActionPanel>} />
      )}
      {favorites.routes && !favorites.error && (
        <List.Section title="Manage">
          <List.Item
            id="add-route"
            icon={Icon.Plus}
            title="Add Route"
            subtitle={favorites.routes.length === 0 ? "No favorite routes yet" : "Save a new From and To"}
            actions={
              <ActionPanel>
                {addAction}
                {searchAction}
              </ActionPanel>
            }
          />
          {favorites.routes.length > 0 && (
            <List.Item
              id="manage-routes"
              icon={Icon.Pencil}
              title="Manage Routes"
              subtitle="Remove saved routes"
              actions={
                <ActionPanel>
                  <Action.Push title="Manage Routes" icon={Icon.Pencil} target={<ManageRoutes />} />
                </ActionPanel>
              }
            />
          )}
        </List.Section>
      )}
      <List.Section title="Favorite Routes">
        {favorites.routes?.map((route, index) => {
          const shown = { from: named(route.from), to: named(route.to) };
          return (
            <List.Item
              key={routeKey(route)}
              icon={Icon.Star}
              title={`${shown.from.name} → ${shown.to.name}`}
              keywords={[route.from.name, route.to.name]}
              accessories={index === 0 ? [{ tag: "Menu Bar" }] : []}
              actions={
                <ActionPanel>
                  <Action.Push title="Show Connections" icon={Icon.Train} target={<ConnectionList route={shown} />} />
                  <Action.Push
                    title="Show Reverse Direction"
                    icon={Icon.Switch}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
                    target={<ConnectionList route={reverseRoute(shown)} />}
                  />
                  <Action
                    title="Move up"
                    icon={Icon.ArrowUp}
                    shortcut={Keyboard.Shortcut.Common.MoveUp}
                    onAction={() => favorites.move(route, -1)}
                  />
                  <Action
                    title="Move Down"
                    icon={Icon.ArrowDown}
                    shortcut={Keyboard.Shortcut.Common.MoveDown}
                    onAction={() => favorites.move(route, 1)}
                  />
                  <Action
                    title="Remove Route"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => confirmRemove(shown, favorites.remove)}
                  />
                  {searchAction}
                  <PlannerAction />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
