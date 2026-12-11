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
import { type Profile, DEFAULT_PROFILE_ID, modelId } from "../lib/model";
import {
  type PromptTemplate,
  isBuiltin,
  removeProfile,
  resolveTemplates,
  upsert,
} from "../lib/settings";
import { ProfileEditor } from "./model-profile-form";
import { CommandDefaults } from "./command-defaults";
import { useConnectionTest } from "../hooks/use-connection-test";
import { TemplateEditor } from "./prompt-template-form";
import { SettingsStatus } from "./settings-status";

function ModelSettings({ store }: { store: SettingsState }) {
  const testConnection = useConnectionTest();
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
      target={<TemplateEditor profiles={store.profiles} save={saveTemplate} />}
    />
  );
  async function deleteProfile(profile: Profile) {
    if (
      Object.values(store.settings.commandModels ?? {}).includes(profile.id)
    ) {
      await showToast(
        Toast.Style.Failure,
        "Profile is in use",
        "Choose another model in Command Defaults first.",
      );
      return;
    }
    if (
      store.settings.templates.some(
        (template) => template.profileId === profile.id,
      )
    ) {
      await showToast(
        Toast.Style.Failure,
        "Profile is in use",
        "Choose another model in the associated prompt templates first.",
      );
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
    <List searchBarPlaceholder="Search model profiles and templates…">
      <List.Section title="Model Profiles">
        {store.profiles.map((profile) => (
          <List.Item
            key={profile.id}
            title={profile.name}
            subtitle={modelId(profile)}
            icon={Icon.Gear}
            accessories={[{ text: new URL(profile.endpoint).host }]}
            actions={
              <ActionPanel>
                {profile.id === DEFAULT_PROFILE_ID ? (
                  <Action
                    title="Edit Default Preferences"
                    icon={Icon.Gear}
                    onAction={openExtensionPreferences}
                  />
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
                  )?.name ?? "Default",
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
                      profiles={store.profiles}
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
  if (store.loading || store.error || store.credentialWarning)
    return <SettingsStatus store={store} />;
  return <ModelSettings store={store} />;
}
