import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { runAction } from "./maczones";

/** The ids are MacZones' own action names (HotkeyAction.rawKey). */
const sections: { title: string; actions: [id: string, title: string][] }[] = [
  {
    title: "Size and Position",
    actions: [
      ["sizeCycle.left", "Left Half"],
      ["sizeCycle.right", "Right Half"],
      ["sizeCycle.up", "Top Half"],
      ["sizeCycle.down", "Bottom Half"],
      ["firstThird", "First Third"],
      ["centerThird", "Center Third"],
      ["lastThird", "Last Third"],
      ["fillDisplay", "Fill Display"],
      ["almostMaximize", "Almost Maximize"],
      ["maximizeHeight", "Maximize Height"],
      ["maximizeWidth", "Maximize Width"],
      ["centerOnDisplay", "Center on Display"],
      ["makeLarger", "Make Larger"],
      ["makeSmaller", "Make Smaller"],
      ["restoreLastPosition", "Restore Last Position"],
    ],
  },
  {
    title: "Zones",
    actions: [
      ["stepZone.left", "Step to Zone Left"],
      ["stepZone.right", "Step to Zone Right"],
      ["stepZone.up", "Step to Zone Above"],
      ["stepZone.down", "Step to Zone Below"],
      ["swapZone.left", "Swap with Zone Left"],
      ["swapZone.right", "Swap with Zone Right"],
      ["swapZone.up", "Swap with Zone Above"],
      ["swapZone.down", "Swap with Zone Below"],
      ["tileWindowsIntoLayout", "Tile Windows into Layout"],
    ],
  },
  {
    title: "Displays and Tools",
    actions: [
      ["moveToDisplay.left", "Move to Previous Display"],
      ["moveToDisplay.right", "Move to Next Display"],
      ["cycleLayout", "Cycle Layout"],
      ["showSnapPalette", "Snap Grid at Pointer"],
      ["toggleFocusMode", "Focus Mode"],
    ],
  },
];

export default function Command() {
  return (
    <List searchBarPlaceholder="Search window actions">
      {sections.map((section) => (
        <List.Section key={section.title} title={section.title}>
          {section.actions.map(([id, title]) => (
            <List.Item
              key={id}
              icon={Icon.AppWindow}
              title={title}
              actions={
                <ActionPanel>
                  <Action title={title} icon={Icon.AppWindow} onAction={() => runAction("action", { name: id })} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
