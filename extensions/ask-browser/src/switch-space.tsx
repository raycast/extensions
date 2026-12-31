import { Setup } from "./setup";
import { readAppearance } from "./appearance";
import { Action, ActionPanel, Icon, List, showHUD } from "@raycast/api";
import { activateSpace, numberKeys } from "./activate-space";
import { AskSetupRequired, listSpaces, Space } from "./ask-cli";
import { showFailureToast, usePromise } from "@raycast/utils";

function groupByProfile(spaces: Space[]) {
  const groups = new Map<number | "default", { title: string; items: { space: Space; index: number }[] }>();
  spaces.forEach((space, index) => {
    const key = space.profile?.id ?? "default";
    const group = groups.get(key) ?? { title: space.profile?.name || "Default", items: [] };
    group.items.push({ space, index });
    groups.set(key, group);
  });
  return Array.from(groups);
}

async function switchSpace(space: Space) {
  try {
    await activateSpace(space.id);
  } catch (error) {
    const message = String(error);
    await showHUD(/assistive|authorized|keystrokes/i.test(message)
      ? "Allow Raycast Accessibility and Automation access"
      : error instanceof Error ? error.message : "Couldn’t switch spaces");
  }
}

async function loadSpaces() {
  const items = await listSpaces();
  const icons = await readAppearance();
  return items.map(space => ({ ...space, icon: icons.get(space.id) }));
}

export default function SwitchSpace() {
  const { data, error, isLoading: loading, revalidate: refresh } = usePromise(loadSpaces, [], {
    onError(error) {
      if (!(error instanceof AskSetupRequired)) {
        void showFailureToast(error, { title: "Couldn’t load Ask spaces" });
      }
    },
  });
  if (error instanceof AskSetupRequired) return <Setup setup={error} loading={loading} refresh={refresh} />;
  const spaces = error ? [] : data ?? [];

  const reload = <Action title="Refresh Spaces" icon={Icon.ArrowClockwise} shortcut={{ modifiers: ["cmd"], key: "r" }} onAction={refresh} />;
  return (
    <List isLoading={loading} searchBarPlaceholder="Search spaces or profiles…">
      {!loading && !spaces.length && (
        <List.EmptyView title={error ? "Couldn’t Load Spaces" : "No Spaces Available"}
          description={error?.message || "Open Ask and check its terminal tool."}
          actions={<ActionPanel>{reload}</ActionPanel>} />
      )}
      {groupByProfile(spaces).map(([key, { title, items }]) => (
        <List.Section key={key} title={title}>
          {items.map(({ space, index }) => (
            <List.Item
              key={space.id}
              title={space.name}
              keywords={[title]}
              icon={space.icon ?? Icon.Circle}
              accessories={space.current ? [{ tag: "Current" }] : index >= numberKeys.length ? [{ text: "No shortcut" }] : []}
              actions={
                <ActionPanel>
                  <Action title={space.current ? "Show Ask" : "Switch Space"} icon={space.current ? Icon.AppWindow : Icon.Switch} onAction={() => switchSpace(space)} />
                  {reload}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
