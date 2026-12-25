import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import ManagePresets from "./manage-recording-presets";
import { launchCleanShot, showFailure } from "./utils";
import {
  buildRecordParams,
  DEFAULT_PRESETS,
  DEFAULT_SCREEN_INFO,
  describeOverflow,
  formatResolution,
  getCustomPresets,
  getScreenInfo,
  Preset,
  presetFitsScreen,
} from "./presets";

export default function Command() {
  const { data: custom = [], isLoading: presetsLoading, revalidate } = useCachedPromise(getCustomPresets);
  const { data: screenData, isLoading: screenLoading } = useCachedPromise(getScreenInfo);
  const screenInfo = screenData ?? DEFAULT_SCREEN_INFO;

  // Raycast calls onPop while it is rendering, when setting state is not allowed.
  function refreshAfterPop() {
    setTimeout(revalidate, 0);
  }

  async function recordAtPreset(preset: Preset, requestedDisplay = 0) {
    // Read the displays now: one may have been connected or removed since the list opened.
    const { displays } = await getScreenInfo();
    const displayIndex = Math.min(requestedDisplay, displays.length - 1);
    const screen = displays[displayIndex];
    if (!presetFitsScreen(preset, screen)) {
      await showFailure("Preset exceeds screen size", "CleanShot will clip to screen bounds");
    }

    await launchCleanShot("record-screen", buildRecordParams(preset, screen, displayIndex));
  }

  function presetItem(preset: Preset) {
    const overflow = describeOverflow(preset, screenInfo.displays);
    const accessories: List.Item.Accessory[] = [];
    if (overflow) {
      accessories.push({ tag: { value: overflow, color: Color.Orange }, icon: Icon.ExclamationMark });
    }

    return (
      <List.Item
        key={preset.id}
        title={preset.name}
        subtitle={formatResolution(preset, screenInfo.primary)}
        icon={Icon.Video}
        accessories={accessories}
        actions={
          <ActionPanel>
            <Action title="Record" icon={Icon.Video} onAction={() => recordAtPreset(preset)} />
            {screenInfo.displays.length > 1 &&
              Array.from({ length: screenInfo.displays.length }, (_, i) => (
                <Action
                  key={i}
                  title={`Record on Display ${i + 1}`}
                  icon={Icon.Desktop}
                  onAction={() => recordAtPreset(preset, i)}
                />
              ))}
            <Action.Push title="Manage Presets" icon={Icon.Gear} target={<ManagePresets />} onPop={refreshAfterPop} />
          </ActionPanel>
        }
      />
    );
  }

  const { primary } = screenInfo;
  const screenLabel = primary.width > 0 ? `Screen: ${primary.width} × ${primary.height}` : "";

  return (
    <List isLoading={presetsLoading || screenLoading} searchBarPlaceholder={`Search presets... ${screenLabel}`}>
      {custom.length > 0 && <List.Section title="Custom Presets">{custom.map((p) => presetItem(p))}</List.Section>}
      <List.Section title="Default Presets">{DEFAULT_PRESETS.map((p) => presetItem(p))}</List.Section>
    </List>
  );
}
