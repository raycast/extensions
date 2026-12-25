import { Action, ActionPanel, Detail, Icon, Keyboard, LocalStorage, open, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { checkPermissions } from "../lib/permissions.ts";
import { SEED_PRESETS } from "../lib/defaults.ts";
import type { Preset } from "../lib/types.ts";
import { runForeground, showErrorToast } from "./raycast.ts";

export const onboardingKey = "onboardingCompleted";

const introduction = `# Welcome to Deep Work Focus

### App & Website Blocking
Block distractions or allow only what you need. Website access is per browser.

### Fullscreen Art Curtain
Cover every display with art. Hold Escape for three seconds to return to work without stopping the timer.

### Presets & Cross-Extension Hooks
Reuse a session and trigger other Raycast commands when it starts or ends.

---

- **⌘1** Morning Journal · 20 min with Art Curtain
- **⌘2** Deep Work · 150 min
- **⌘3** Skip Setup`;

export function Setup({ onChoose }: { onChoose?: (preset: Preset) => void }) {
  const { pop } = useNavigation();
  const { data, isLoading, revalidate } = usePromise(checkPermissions, []);

  async function finish(preset?: Preset) {
    try {
      await LocalStorage.setItem(onboardingKey, true);
    } catch {
      await showErrorToast("Could Not Save Setup", "Setup may appear again next time.");
    }
    if (preset) onChoose?.(preset);
    pop();
  }

  const unknown = isLoading ? "Checking…" : "Unknown";
  return (
    <Detail
      navigationTitle={onChoose ? "Run Setup" : "Check Permissions"}
      isLoading={isLoading}
      markdown={
        onChoose
          ? introduction
          : "## Website Blocking\n\nAutomation lets Deep Work Focus check the active tab. Accessibility provides a fallback and is required for Firefox and Zen.\n\nOpen a browser and re-check. If consent is needed, visit a site during a session with website rules."
      }
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Accessibility"
            text={!data || isLoading ? unknown : data.accessibility ? "Allowed" : "Off"}
          />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Browser Automation" />
          {!data || isLoading ? (
            <Detail.Metadata.Label title={unknown} />
          ) : data.browsers.length ? (
            data.browsers.map(({ name, status }) => <Detail.Metadata.Label key={name} title={name} text={status} />)
          ) : (
            <Detail.Metadata.Label title="No compatible browser open" />
          )}
          <Detail.Metadata.Label title="Firefox and Zen use Accessibility." />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {onChoose && (
            <ActionPanel.Section title="Review in Session Form">
              {SEED_PRESETS.map((preset, index) => (
                <Action
                  key={preset.id}
                  shortcut={{ modifiers: ["cmd"], key: index === 0 ? "1" : "2" }}
                  title={`Choose ${preset.name}${preset.config.curtain ? " with Art Curtain" : ""}`}
                  icon={preset.config.curtain ? Icon.Image : Icon.Clock}
                  onAction={() => finish(preset)}
                />
              ))}
              <Action
                title="Skip Setup"
                shortcut={{ modifiers: ["cmd"], key: "3" }}
                icon={Icon.ArrowRight}
                onAction={() => finish()}
              />
            </ActionPanel.Section>
          )}
          <ActionPanel.Section>
            <Action
              title="Recheck Permissions"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
            <Action
              title="Open Accessibility Settings"
              icon={Icon.Gear}
              onAction={() =>
                runForeground(
                  () => open("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"),
                  true,
                )
              }
            />
            <Action
              title="Open Automation Settings"
              icon={Icon.Gear}
              onAction={() =>
                runForeground(
                  () => open("x-apple.systempreferences:com.apple.preference.security?Privacy_Automation"),
                  true,
                )
              }
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
