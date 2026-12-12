import { Action, ActionPanel, Form, useNavigation } from "@raycast/api";
import { PREFERENCES_PROFILE_ID } from "../lib/model";
import type { SettingsState } from "../hooks/use-settings";
import {
  commandNames,
  workflowModes,
  type CommandModels,
} from "../lib/settings";

export function CommandDefaults({ store }: { store: SettingsState }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle="Command Defaults"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Command Defaults"
            onSubmit={async (values: CommandModels) => {
              const commandModels: CommandModels = {};
              for (const mode of workflowModes)
                if (values[mode]) commandModels[mode] = values[mode];
              if (
                await store.update((settings) => ({
                  ...settings,
                  commandModels,
                }))
              )
                pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Automatic uses the template’s model when available, then the Default Provider from Manage AI Settings." />
      {workflowModes.map((mode) => (
        <Form.Dropdown
          key={mode}
          id={mode}
          title={commandNames[mode]}
          defaultValue={store.settings.commandModels?.[mode] ?? ""}
        >
          <Form.Dropdown.Item value="" title="Automatic" />
          <Form.Dropdown.Item
            value={PREFERENCES_PROFILE_ID}
            title="Extension Preferences"
          />
          {store.settings.profiles.map((profile) => (
            <Form.Dropdown.Item
              key={profile.id}
              value={profile.id}
              title={`${profile.name} · ${profile.model}`}
            />
          ))}
        </Form.Dropdown>
      ))}
    </Form>
  );
}
