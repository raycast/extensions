import { Action, ActionPanel, Icon, List, useNavigation } from "@raycast/api";
import { type Profile, modelId } from "../lib/model";

export function ModelPicker({
  profiles,
  selected,
  onSelect,
  title = "Switch Model",
  actionTitle = "Select Model",
}: {
  profiles: Profile[];
  selected?: string;
  title?: string;
  actionTitle?: string;
  onSelect: (profile: Profile) => Promise<boolean>;
}) {
  const { pop } = useNavigation();
  return (
    <List
      navigationTitle={title}
      searchBarPlaceholder="Search model profiles…"
      selectedItemId={selected}
    >
      {profiles.map((profile) => (
        <List.Item
          key={profile.id}
          id={profile.id}
          title={profile.name}
          subtitle={modelId(profile)}
          icon={profile.id === selected ? Icon.CheckCircle : Icon.Gear}
          accessories={[{ text: new URL(profile.endpoint).host }]}
          actions={
            <ActionPanel>
              <Action
                title={actionTitle}
                icon={Icon.CheckCircle}
                onAction={async () => {
                  if (await onSelect(profile)) pop();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
