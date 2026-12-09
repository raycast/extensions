import {
  Action,
  ActionPanel,
  confirmAlert,
  Detail,
  Icon,
  openExtensionPreferences,
} from "@raycast/api";
import type { SettingsState } from "../hooks/use-settings";

export function SettingsStatus({ store }: { store: SettingsState }) {
  return (
    <Detail
      isLoading={store.loading}
      markdown={
        store.error
          ? `# Could not load AI settings\n\n${store.error}`
          : store.credentialWarning
            ? "# Default endpoint changed\n\nThe API endpoint was changed but the previously configured API key is still present. To avoid sending it to another server, confirm that this key belongs to the new endpoint or update it in Extension Preferences. No model request has been sent."
            : "Loading AI settings…"
      }
      actions={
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
        </ActionPanel>
      }
    />
  );
}
