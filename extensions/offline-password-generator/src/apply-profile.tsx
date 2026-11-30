import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useNavigation } from "@raycast/api";
import { type PasswordProfile } from "./lib/profiles";
import { type ProfileLoadResult } from "./lib/profile-store";

export function ApplyProfile(props: {
  builtins: readonly PasswordProfile[];
  saved: readonly PasswordProfile[];
  load: ProfileLoadResult;
  onApply: (profile: PasswordProfile) => void;
}) {
  const { pop } = useNavigation();

  function select(profile: PasswordProfile): void {
    props.onApply(profile);
    pop();
  }

  return (
    <List searchBarPlaceholder="Search profiles" filtering>
      <List.Section title="Built-in">
        {props.builtins.map((profile) => (
          <List.Item
            key={profile.id}
            title={profile.name}
            subtitle={profile.type}
            icon={Icon.Layers}
            actions={
              <ActionPanel>
                <Action title="Apply Profile" icon={Icon.Check} onAction={() => select(profile)} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Your Profiles">
        {props.load.status === "corrupt" ? (
          <List.Item title="Saved profiles are unreadable" icon={Icon.ExclamationMark} />
        ) : null}
        {props.load.status === "unsupported-version" ? (
          <List.Item title="Saved profiles use an unsupported version" icon={Icon.ExclamationMark} />
        ) : null}
        {props.saved.map((profile) => (
          <List.Item
            key={profile.id}
            title={profile.name}
            subtitle={profile.type}
            icon={Icon.Person}
            actions={
              <ActionPanel>
                <Action title="Apply Profile" icon={Icon.Check} onAction={() => select(profile)} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
