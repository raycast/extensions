import { Setup } from "./setup";
import { readAppearance } from "./appearance";
import { Action, ActionPanel, Icon, List, showHUD, showToast, Toast } from "@raycast/api";
import { activateSpace, numberKeys } from "./activate-space";
import { AskSetupRequired, listSpaces, Space } from "./ask-cli";
import { useEffect, useState } from "react";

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

export default function SwitchSpace() {
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [setup, setSetup] = useState<AskSetupRequired>();
  const [loading, setLoading] = useState(true);

  async function refresh() {
    setLoading(true);
    try {
      const items = await listSpaces();
      const icons = await readAppearance();
      setSetup(undefined);
      setSpaces(items.map((space) => ({ ...space, icon: icons.get(space.id) })));
    } catch (error) {
      setSpaces([]);
      setSetup(error instanceof AskSetupRequired ? error : undefined);
      if (error instanceof AskSetupRequired) return;
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn’t load Ask spaces",
        message: String(error),
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  if (setup) return <Setup setup={setup} loading={loading} refresh={refresh} />;

  const reload = <Action title="Refresh Spaces" icon={Icon.ArrowClockwise} shortcut={{ modifiers: ["cmd"], key: "r" }} onAction={refresh} />;
  return (
    <List isLoading={loading} searchBarPlaceholder="Search spaces or profiles…">
      {!loading && !spaces.length && (
        <List.EmptyView title="No Spaces Available" description="Open Ask and check its terminal tool."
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
                  <Action title={space.current ? "Show Ask" : "Switch Space"} onAction={() => switchSpace(space)} />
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
