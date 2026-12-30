import { Action, ActionPanel, Icon, List } from "@raycast/api";

const actions = (
  <ActionPanel>
    <Action.Open
      title="Open System Settings"
      icon={Icon.Gear}
      target="x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"
    />
  </ActionPanel>
);

export function FullDiskAccessError({ description }: { description: string }) {
  return (
    <List searchBarPlaceholder="Full Disk Access needed to search">
      <List.EmptyView
        icon={Icon.Lock}
        title="Raycast needs full disk access."
        description={`${description}\nYou can revert this access in System Settings whenever you want.`}
        actions={actions}
      />
    </List>
  );
}

/** For lists that still have something to show without the access. */
export function FullDiskAccessItem({ subtitle }: { subtitle: string }) {
  return <List.Item icon={Icon.Lock} title="Raycast needs full disk access" subtitle={subtitle} actions={actions} />;
}
