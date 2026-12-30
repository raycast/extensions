import { Action, ActionPanel, Icon } from "@raycast/api";
import { useViewOptions } from "../hooks/useViewOptions";

// Switches between List and Grid, and between digital and analog cards in Grid.
export function ActionSwitchView() {
  const { layout, setLayout, cardStyle, setCardStyle } = useViewOptions();
  return (
    <ActionPanel.Section>
      <Action
        icon={layout === "List" ? Icon.AppWindowGrid3x3 : Icon.AppWindowList}
        title={layout === "List" ? "Switch to Grid Layout" : "Switch to List Layout"}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "l" },
          Windows: { modifiers: ["ctrl", "shift"], key: "l" },
        }}
        onAction={() => setLayout(layout === "List" ? "Grid" : "List")}
      />
      {layout === "Grid" && (
        <Action
          icon={Icon.Clock}
          title={cardStyle === "Digital" ? "Show Analog Clocks" : "Show Digital Clocks"}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "a" },
            Windows: { modifiers: ["ctrl", "shift"], key: "a" },
          }}
          onAction={() => setCardStyle(cardStyle === "Digital" ? "Analog" : "Digital")}
        />
      )}
    </ActionPanel.Section>
  );
}
