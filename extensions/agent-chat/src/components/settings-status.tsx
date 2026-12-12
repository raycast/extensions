import {
  Action,
  ActionPanel,
  confirmAlert,
  Detail,
  Icon,
  openExtensionPreferences,
} from "@raycast/api";
import type { SettingsState } from "../hooks/use-settings";
import type { ModelOptions } from "../lib/model";
import { ModelOptionsForm } from "./model-options-form";

export function PreferenceOptionsAction({
  store,
  options,
}: {
  store: SettingsState;
  options: ModelOptions;
}) {
  return (
    <Action.Push
      title="Edit Model Options"
      icon={Icon.Gear}
      target={
        <ModelOptionsForm
          options={options}
          save={(preferenceOptions) =>
            store.update((settings) => ({ ...settings, preferenceOptions }))
          }
        />
      }
    />
  );
}

export function PreferenceActions({ store }: { store: SettingsState }) {
  return (
    <ActionPanel>
      {store.credentialWarning && (
        <Action
          title="Confirm API Key for New Endpoint"
          icon={Icon.CheckCircle}
          onAction={async () => {
            if (
              await confirmAlert({
                title: "Use Existing API Key?",
                message:
                  "Only continue if you trust the new API endpoint and this key is intended for it.",
                primaryAction: { title: "Confirm Endpoint" },
              })
            )
              await store.approveDefaultEndpoint();
          }}
        />
      )}
      <Action
        title="Open Extension Preferences"
        icon={Icon.Gear}
        onAction={openExtensionPreferences}
      />
      {store.preferenceError && (
        <PreferenceOptionsAction
          store={store}
          options={store.settings.preferenceOptions ?? {}}
        />
      )}
      <Action
        title="Reload Model Settings"
        icon={Icon.ArrowClockwise}
        onAction={store.reload}
      />
    </ActionPanel>
  );
}

export function SettingsStatus({ store }: { store: SettingsState }) {
  const error = store.error ?? store.preferenceError;
  return (
    <Detail
      isLoading={store.loading}
      markdown={
        error
          ? `# Could not load AI settings\n\n${error}`
          : store.credentialWarning
            ? "# Extension Preferences endpoint changed\n\nConfirm that your existing API key belongs to the new endpoint, or update the key in Extension Preferences."
            : "Loading AI settings…"
      }
      actions={<PreferenceActions store={store} />}
    />
  );
}
