import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  List,
  Toast,
  confirmAlert,
  openExtensionPreferences,
  showToast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { MemoryCache } from "../lib/cache";
import { OdooClient } from "../lib/client";
import { invalidateConnectionVerification } from "../lib/connection-cache";
import { toUserMessage } from "../lib/errors";
import { deleteProfile, getActiveProfile, listProfiles, setActiveProfile } from "../lib/profiles";
import { clearProfileCache } from "../lib/raycast-cache";
import { getResolvedPreferences } from "../lib/raycast-preferences";
import { raycastStore } from "../lib/raycast-storage";
import { Profile } from "../lib/types";
import { redactUrlCredentials } from "../lib/url";
import ProfileForm from "./ProfileForm";

interface Props {
  onChanged?: () => void;
  isRoot?: boolean;
}

export default function ProfileSwitcher({ onChanged, isRoot = false }: Props) {
  const { pop } = useNavigation();
  const { data, isLoading, error, revalidate } = usePromise(
    async () => {
      const [all, active] = await Promise.all([listProfiles(raycastStore), getActiveProfile(raycastStore)]);
      return { profiles: all, activeId: active?.id ?? null };
    },
    [],
    { onError: () => undefined },
  );
  const profiles = data?.profiles ?? [];
  const activeId = data?.activeId ?? null;

  const afterChange = async () => {
    onChanged?.();
    await revalidate();
  };

  const handleActivate = async (profile: Profile) => {
    try {
      await setActiveProfile(raycastStore, profile.id);
      showToast({ style: Toast.Style.Success, title: "Active profile", message: profile.name });
      await afterChange();
      if (!isRoot) {
        pop();
      }
    } catch (error) {
      showFailureToast({
        title: "Could not switch profile",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const handleDelete = async (profile: Profile) => {
    const confirmed = await confirmAlert({
      title: `Delete "${profile.name}"?`,
      message:
        "This removes the saved URL, login and API key from this device. The Odoo API key itself is not revoked.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    try {
      await deleteProfile(raycastStore, profile.id);
      invalidateConnectionVerification(profile.id);
      clearProfileCache(profile.id);
      showToast({ style: Toast.Style.Success, title: "Profile deleted", message: profile.name });
      await afterChange();
    } catch (error) {
      showFailureToast({
        title: "Could not delete profile",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const handleTest = async (profile: Profile) => {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Testing connection", message: profile.name });
    try {
      const prefs = getResolvedPreferences();
      const client = new OdooClient({
        profile,
        apiMode: prefs.apiMode,
        cache: new MemoryCache(),
        allowInsecureLoopback: prefs.allowInsecureLoopback,
      });
      const info = await client.testConnection();
      toast.style = Toast.Style.Success;
      toast.title = "Connection successful";
      toast.message = info.mode === "json2" ? "Using Odoo JSON-2 API" : "Using legacy JSON-RPC API";
    } catch (error) {
      const message = toUserMessage(error);
      toast.style = Toast.Style.Failure;
      toast.title = message.title;
      toast.message = message.message;
    }
  };

  if (error) {
    const message = toUserMessage(error);
    return (
      <List navigationTitle="Odoo Profiles">
        <List.EmptyView
          icon={Icon.Warning}
          title={message.title}
          description={message.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => revalidate()}
              />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} navigationTitle="Odoo Profiles" searchBarPlaceholder="Filter profiles...">
      <List.Section title="Profiles" subtitle={`${profiles.length} saved`}>
        {profiles.map((profile) => {
          const isActive = profile.id === activeId;
          return (
            <List.Item
              key={profile.id}
              icon={isActive ? Icon.CheckCircle : Icon.Circle}
              title={profile.name}
              subtitle={`${redactUrlCredentials(profile.url)} · ${profile.database}`}
              accessories={[
                { text: profile.login },
                ...(isActive ? [{ tag: { value: "Active", color: Color.Green } }] : []),
              ]}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    {!isActive ? (
                      <Action
                        title="Set Active Profile"
                        icon={Icon.CheckCircle}
                        onAction={() => handleActivate(profile)}
                      />
                    ) : null}
                    <Action.Push
                      title="Edit Profile"
                      icon={Icon.Pencil}
                      target={
                        <ProfileForm profile={profile} onSaved={afterChange} navigationTitle={`Edit ${profile.name}`} />
                      }
                    />
                    <Action
                      title="Test Connection"
                      icon={Icon.Globe}
                      shortcut={{
                        macOS: { modifiers: ["cmd"], key: "t" },
                        Windows: { modifiers: ["ctrl"], key: "t" },
                      }}
                      onAction={() => handleTest(profile)}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action.Push
                      title="Add Profile"
                      icon={Icon.Plus}
                      shortcut={Keyboard.Shortcut.Common.New}
                      target={<ProfileForm onSaved={afterChange} navigationTitle="Add Odoo Profile" />}
                    />
                    <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
                    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action
                      title="Delete Profile"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={() => handleDelete(profile)}
                    />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      {!isLoading && profiles.length === 0 ? (
        <List.EmptyView
          icon={Icon.Person}
          title="No profiles yet"
          description="Add an Odoo connection profile to get started."
          actions={
            <ActionPanel>
              <Action.Push
                title="Add Profile"
                icon={Icon.Plus}
                target={<ProfileForm onSaved={afterChange} navigationTitle="Add Odoo Profile" />}
              />
            </ActionPanel>
          }
        />
      ) : null}
    </List>
  );
}
