import { Action, Icon } from "@raycast/api";
import { useStreamerMode } from "../utils/useStreamerMode";

export function StreamerModeAction() {
  const { isEnabled, toggle } = useStreamerMode();

  return (
    <Action
      title={isEnabled ? "Disable Streamer Mode" : "Enable Streamer Mode"}
      icon={isEnabled ? Icon.Eye : Icon.EyeDisabled}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "h" },
        Windows: { modifiers: ["ctrl", "shift"], key: "h" },
      }}
      onAction={toggle}
    />
  );
}
