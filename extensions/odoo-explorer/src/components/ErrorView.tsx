import { Action, ActionPanel, Icon, List, openExtensionPreferences, Keyboard } from "@raycast/api";
import { ReactNode } from "react";
import { toUserMessage } from "../lib/errors";
import { Profile } from "../lib/types";
import ProfileForm from "./ProfileForm";
import ProfileSwitcher from "./ProfileSwitcher";

interface Props {
  error: unknown;
  context?: { model?: string; notInstalledHint?: string };
  profile?: Profile;
  onRetry?: () => void;
  onProfilesChanged?: () => void;
  extraActions?: ReactNode;
}

export default function ErrorView({ error, context, profile, onRetry, onProfilesChanged, extraActions }: Props) {
  const message = toUserMessage(error, context);

  return (
    <List>
      <List.EmptyView
        icon={Icon.Warning}
        title={message.title}
        description={message.message}
        actions={
          <ActionPanel>
            {onRetry ? (
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={onRetry}
              />
            ) : null}
            {profile ? (
              <Action.Push
                title="Edit Profile"
                icon={Icon.Pencil}
                target={
                  <ProfileForm profile={profile} onSaved={onProfilesChanged} navigationTitle={`Edit ${profile.name}`} />
                }
              />
            ) : null}
            <Action.Push
              title="Switch Profile"
              icon={Icon.Switch}
              target={<ProfileSwitcher onChanged={onProfilesChanged} />}
            />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            {extraActions}
          </ActionPanel>
        }
      />
    </List>
  );
}
