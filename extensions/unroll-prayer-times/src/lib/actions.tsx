import { Action, ActionPanel, Icon, openExtensionPreferences, Keyboard } from "@raycast/api";

import { UNROLL_URL } from "./brand";

/** The actions every view ends with. */
export function CommonActions(props: { onReload?: () => void }) {
  return (
    <ActionPanel.Section>
      {props.onReload && (
        <Action
          title="Reload"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={props.onReload}
        />
      )}
      <Action title="Change City or Method" icon={Icon.Gear} onAction={openExtensionPreferences} />
      <Action.OpenInBrowser title="Get Unroll for iPhone" icon={Icon.Mobile} url={UNROLL_URL} />
    </ActionPanel.Section>
  );
}
