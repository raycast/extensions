import { Action, ActionPanel, Icon, List, Toast, closeMainWindow, open, showHUD, showToast } from "@raycast/api";
import { isLidnightInstalled, readLidnightStatus } from "./status.ts";
import { APP_TAGLINE, DOWNLOAD_URL, KEEP_AWAKE_PRESETS, STOP_URL, type KeepAwakePreset } from "./urls.ts";

async function showInstallFallbackToast() {
  await showToast({
    style: Toast.Style.Failure,
    title: "Could Not Open Lidnight",
    message: APP_TAGLINE,
    primaryAction: {
      title: "Download Lidnight",
      onAction: async (toast) => {
        await open(DOWNLOAD_URL);
        await toast.hide();
      },
    },
  });
}

export default function StartKeepAwakeCommand() {
  const installed = isLidnightInstalled();
  const status = readLidnightStatus();

  if (!installed) {
    return (
      <List searchBarPlaceholder="Install Lidnight to start keep-awake...">
        <List.EmptyView
          icon={Icon.Moon}
          title="Lidnight Is Not Installed"
          description={APP_TAGLINE}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Download Lidnight" url={DOWNLOAD_URL} icon={Icon.Download} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  async function openLidnightAndNotify(url: string, hudMessage: string) {
    try {
      await open(url);
      await closeMainWindow();
      await showHUD(hudMessage);
    } catch {
      await showInstallFallbackToast();
    }
  }

  async function startPreset(preset: KeepAwakePreset) {
    await openLidnightAndNotify(preset.url, `Lidnight: ${preset.title}`);
  }

  return (
    <List searchBarPlaceholder="Choose a Lidnight keep-awake duration...">
      <List.Section title="Keep Awake Presets" subtitle={status.active ? "Currently active" : undefined}>
        {KEEP_AWAKE_PRESETS.map((preset) => (
          <List.Item
            key={preset.id}
            icon={preset.id === "auto" ? Icon.Stars : Icon.Clock}
            title={preset.title}
            subtitle={preset.subtitle}
            actions={
              <ActionPanel>
                <Action title={preset.title} icon={Icon.Play} onAction={() => startPreset(preset)} />
                <Action
                  title="Stop Keep Awake"
                  icon={Icon.Stop}
                  onAction={() => openLidnightAndNotify(STOP_URL, "Lidnight: Stopped keep-awake")}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
