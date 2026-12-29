import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { connect } from "../use-roon";

export const NotConnected = () => (
  <List.EmptyView
    icon={Icon.WifiDisabled}
    title="Not Connected to Roon"
    description="Connect once and enable the extension in Roon Settings > Extensions."
    actions={
      <ActionPanel>
        <Action title="Connect to Roon" icon={Icon.Link} onAction={connect} />
      </ActionPanel>
    }
  />
);
