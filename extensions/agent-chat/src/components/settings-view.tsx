import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { type SettingsState, useSettings } from "../hooks/use-settings";
import { type Profile, PREFERENCES_PROFILE_ID, modelId } from "../lib/model";
import {
  type PromptTemplate,
  defaultProfileId,
  isBuiltin,
  profileInUse,
  removeProfile,
  resolveTemplates,
  upsert,
} from "../lib/settings";
import { ModelPicker } from "./model-picker";
import { ProfileEditor } from "./model-profile-form";
import { CommandDefaults } from "./command-defaults";
import { useConnectionTest } from "../hooks/use-connection-test";
import { TemplateEditor } from "./prompt-template-form";
import {
  PreferenceActions,
  PreferenceOptionsAction,
  SettingsStatus,
} from "./settings-status";

function ModelSettings({ store }: { store: SettingsState }) {
  const testConnection = useConnectionTest();
  const selectedId = defaultProfileId(store.settings);
  const defaultProvider = store.profiles.find(
    (profile) => profile.id === selectedId,
  );
  const saveProfile = (profile: Profile) =>
    store.update((settings) => ({
      ...settings,
      profiles: upsert(settings.profiles, profile),
    }));
  const saveTemplate = (template: PromptTemplate) =>
    store.update((settings) => ({
      ...settings,
      templates: upsert(settings.templates, template),
    }));
  const addProfile = (
    <Action.Push
      title="Add Model Profile"
      icon={Icon.Plus}
      target={<ProfileEditor save={saveProfile} />}
    />
  );
  const addTemplate = (
    <Action.Push
      title="New Prompt Template"
      icon={Icon.Plus}
      target={
        <TemplateEditor
          profiles={store.settings.profiles}
          save={saveTemplate}
        />
      }
    />
  );
  async function deleteProfile(profile: Profile) {
    const reason = profileInUse(store.settings, profile.id);
    if (reason) {
      await showToast(Toast.Style.Failure, "Profile is in use", reason);
      return;
    }
    if (
      await confirmAlert({
        title: `Delete ${profile.name}?`,
        message: "The saved endpoint and API key will be removed.",
        primaryAction: {
          title: "Delete Profile",
          style: Alert.ActionStyle.Destructive,
        },
      })
    )
      await store.update((settings) => removeProfile(settings, profile.id));
  }
  async function deleteTemplate(template: PromptTemplate) {
    const builtin = isBuiltin(template.id);
    if (
      await confirmAlert({
        title: builtin ? "Reset this template?" : `Delete ${template.name}?`,
        primaryAction: {
          title: builtin ? "Reset Template" : "Delete Template",
          style: Alert.ActionStyle.Destructive,
        },
      })
    )
      await store.update((settings) => ({
        ...settings,
        templates: settings.templates.filter((item) => item.id !== template.id),
      }));
  }
  return (
    <List searchBarPlaceholder="Search providers, model profiles, and templates…">
      <List.Item
        title="Default Provider"
        subtitle={defaultProvider?.name ?? "Check Extension Preferences"}
        accessories={
          defaultProvider ? [{ text: modelId(defaultProvider) }] : []
        }
        icon={Icon.Star}
        actions={
          <ActionPanel>
            {store.profiles.length > 0 && (
              <Action.Push
                title="Choose Default Provider"
                target={
                  <ModelPicker
                    title="Default Provider"
                    actionTitle="Set as Default Provider"
                    selected={selectedId}
                    profiles={store.profiles}
                    onSelect={(profile) =>
                      store.update((settings) => ({
                        ...settings,
                        defaultProfileId: profile.id,
                      }))
                    }
                  />
                }
              />
            )}
            {addProfile}
          </ActionPanel>
        }
      />
      <List.Section title="Model Profiles">
        {(store.credentialWarning || store.preferenceError) && (
          <List.Item
            title="Extension Preferences"
            subtitle={
              store.preferenceError ?? "Confirm the changed API endpoint"
            }
            icon={Icon.ExclamationMark}
            actions={<PreferenceActions store={store} />}
          />
        )}
        {store.profiles.map((profile) => (
          <List.Item
            key={profile.id}
            title={profile.name}
            subtitle={modelId(profile)}
            icon={Icon.Gear}
            accessories={[{ text: new URL(profile.endpoint).host }]}
            actions={
              <ActionPanel>
                {profile.id === PREFERENCES_PROFILE_ID ? (
                  <>
                    <Action
                      title="Open Extension Preferences"
                      icon={Icon.Gear}
                      onAction={openExtensionPreferences}
                    />
                    <PreferenceOptionsAction store={store} options={profile} />
                  </>
                ) : (
                  <>
                    <Action.Push
                      title="Edit Profile"
                      icon={Icon.Pencil}
                      target={
                        <ProfileEditor profile={profile} save={saveProfile} />
                      }
                    />
                    <Action
                      title="Delete Profile"
                      style={Action.Style.Destructive}
                      icon={Icon.Trash}
                      onAction={() => deleteProfile(profile)}
                    />
                  </>
                )}
                <Action
                  title="Test Model Connection"
                  icon={Icon.Network}
                  onAction={() => testConnection(profile)}
                />
                {addProfile}
                {addTemplate}
              </ActionPanel>
            }
          />
        ))}
        <List.Item
          title="Add Model Profile"
          icon={Icon.Plus}
          actions={<ActionPanel>{addProfile}</ActionPanel>}
        />
      </List.Section>
      <List.Section title="Commands">
        <List.Item
          title="Command Defaults"
          subtitle="Choose a model for each command"
          icon={Icon.List}
          actions={
            <ActionPanel>
              <Action.Push
                title="Edit Command Defaults"
                target={<CommandDefaults store={store} />}
              />
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Prompt Templates">
        {resolveTemplates(store.settings).map((template) => (
          <List.Item
            key={template.id}
            title={template.name}
            subtitle={isBuiltin(template.id) ? "Built-in" : "Custom"}
            icon={Icon.Document}
            accessories={[
              {
                text:
                  store.profiles.find(
                    (profile) => profile.id === template.profileId,
                  )?.name ??
                  (template.profileId
                    ? "Extension Preferences"
                    : "Default Provider"),
              },
            ]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Edit Template"
                  icon={Icon.Pencil}
                  target={
                    <TemplateEditor
                      template={template}
                      profiles={store.settings.profiles}
                      save={saveTemplate}
                    />
                  }
                />
                {store.settings.templates.some(
                  (item) => item.id === template.id,
                ) && (
                  <Action
                    title={
                      isBuiltin(template.id)
                        ? "Reset to Default"
                        : "Delete Template"
                    }
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    onAction={() => deleteTemplate(template)}
                  />
                )}
                {addTemplate}
                {addProfile}
              </ActionPanel>
            }
          />
        ))}
        <List.Item
          title="New Prompt Template"
          icon={Icon.Plus}
          actions={<ActionPanel>{addTemplate}</ActionPanel>}
        />
      </List.Section>
    </List>
  );
}

export function ManageSettings() {
  const store = useSettings();
  if (store.loading || store.error) return <SettingsStatus store={store} />;
  return <ModelSettings store={store} />;
}
