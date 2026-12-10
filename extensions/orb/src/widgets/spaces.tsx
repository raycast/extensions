import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { selectSpace } from "../orb";
import { hud, spaces } from "../run";
import { useLive } from "./live";

export default function SpacesWidget() {
  const { data, error, isLoading, revalidate } = useLive(spaces);
  const problem = error ? "Could not reach Orb" : typeof data === "string" ? data : undefined;
  const list = typeof data === "string" || error ? [] : (data ?? []);
  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <ActionPanel>
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={problem ?? (isLoading ? "Asking Orb" : "No Spaces in Orb")} />
      {list.slice(0, 12).map((space) => (
        <Widget.List.Item
          key={space.id}
          id={space.id}
          title={space.name}
          subtitle={`${space.tabs.length} ${space.tabs.length === 1 ? "tab" : "tabs"}`}
          icon={Icon.Layers}
          accessories={space.current ? [{ text: "Current" }] : []}
          actions={
            <ActionPanel>
              <Action
                title="Switch to Space"
                icon={Icon.Switch}
                onAction={() => hud(selectSpace, () => "", space.id).then(revalidate)}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
