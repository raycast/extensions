import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useState } from "react";
import {
  ModelSettings,
  defaultModelSettings,
  loadModelSettings,
  moveModel,
  saveModelSettings,
  toggleModel,
} from "../lib/model-settings";
import { raycastStore } from "../lib/raycast-storage";
import { ModelConfig } from "../lib/types";
import { ALL_MODEL_CONFIGS } from "../models/registry";
import ProfileSwitcher from "./ProfileSwitcher";

interface Props {
  onChanged?: () => void;
  onProfilesChanged?: () => void;
}

export default function ModelSettingsView({ onChanged, onProfilesChanged }: Props) {
  const [enabled, setEnabled] = useState<string[]>([]);
  const [lastUsedModel, setLastUsedModel] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const settings = await loadModelSettings(raycastStore);
      setEnabled(settings.enabled);
      setLastUsedModel(settings.lastUsedModel);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const persist = async (next: ModelSettings): Promise<boolean> => {
    try {
      const saved = await saveModelSettings(raycastStore, next);
      setEnabled(saved.enabled);
      setLastUsedModel(saved.lastUsedModel);
      onChanged?.();
      return true;
    } catch (error) {
      showFailureToast({
        title: "Could not save model settings",
        message: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  };

  const handleToggle = async (config: ModelConfig) => {
    try {
      const next = toggleModel({ enabled, lastUsedModel }, config.model);
      const saved = await persist(next);
      if (saved) {
        showToast({
          style: Toast.Style.Success,
          title: next.enabled.includes(config.model) ? "Model enabled" : "Model disabled",
          message: config.title,
        });
      }
    } catch (error) {
      showFailureToast({
        title: "Cannot change model",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const handleMove = async (config: ModelConfig, direction: "up" | "down") => {
    const next = moveModel({ enabled, lastUsedModel }, config.model, direction);
    const unchanged =
      next.enabled.length === enabled.length && next.enabled.every((model, index) => model === enabled[index]);
    if (!unchanged) {
      await persist(next);
    }
  };

  const handleReset = async () => {
    const saved = await persist(defaultModelSettings());
    if (saved) {
      showToast({ style: Toast.Style.Success, title: "Models reset to defaults" });
    }
  };

  const enabledConfigs = enabled
    .map((model) => ALL_MODEL_CONFIGS.find((config) => config.model === model))
    .filter((config): config is ModelConfig => Boolean(config));
  const disabledConfigs = ALL_MODEL_CONFIGS.filter((config) => !enabled.includes(config.model));

  return (
    <List isLoading={isLoading} navigationTitle="Model Settings" searchBarPlaceholder="Filter models...">
      <List.Section title="Enabled Models" subtitle={`${enabledConfigs.length} searched by cross-model Search Odoo`}>
        {enabledConfigs.map((config) => (
          <List.Item
            key={config.model}
            icon={config.icon ?? Icon.CheckCircle}
            title={config.title}
            subtitle={config.description ?? config.model}
            accessories={[
              ...(config.model === lastUsedModel ? [{ tag: { value: "Last Used", color: Color.Blue } }] : []),
              { tag: { value: "Enabled", color: Color.Green } },
            ]}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action title="Disable Model" icon={Icon.Circle} onAction={() => handleToggle(config)} />
                  <Action
                    title="Move up"
                    icon={Icon.ArrowUp}
                    shortcut={Keyboard.Shortcut.Common.MoveUp}
                    onAction={() => handleMove(config, "up")}
                  />
                  <Action
                    title="Move Down"
                    icon={Icon.ArrowDown}
                    shortcut={Keyboard.Shortcut.Common.MoveDown}
                    onAction={() => handleMove(config, "down")}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action title="Reset to Defaults" icon={Icon.ArrowCounterClockwise} onAction={handleReset} />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action.Push
                    title="Manage Profiles"
                    icon={Icon.Person}
                    target={<ProfileSwitcher onChanged={onProfilesChanged ?? onChanged} />}
                  />
                  <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Available Models" subtitle={`${disabledConfigs.length} not searched by Search Odoo`}>
        {disabledConfigs.map((config) => (
          <List.Item
            key={config.model}
            icon={config.icon ?? Icon.Circle}
            title={config.title}
            subtitle={config.description ?? config.model}
            accessories={[{ tag: { value: "Disabled", color: Color.SecondaryText } }]}
            actions={
              <ActionPanel>
                <Action title="Enable Model" icon={Icon.CheckCircle} onAction={() => handleToggle(config)} />
                <ActionPanel.Section>
                  <Action title="Reset to Defaults" icon={Icon.ArrowCounterClockwise} onAction={handleReset} />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action.Push
                    title="Manage Profiles"
                    icon={Icon.Person}
                    target={<ProfileSwitcher onChanged={onProfilesChanged ?? onChanged} />}
                  />
                  <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
