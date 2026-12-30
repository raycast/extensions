import {
  Action,
  ActionPanel,
  Alert,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useState } from "react";
import { ToolPreset } from "../lib/presets";
import { CommandDefinition } from "../lib/types";
import {
  deleteToolPresetById,
  duplicateToolPresetById,
  getToolPresets,
  renameToolPresetById,
  saveToolPreset,
} from "./storage";

function formatPresetSummary(params: Record<string, string>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== "");
  if (entries.length === 0) {
    return "Default parameters";
  }
  return entries.map(([k, v]) => `${k}: ${v.replace(/\r?\n/g, "↵")}`).join(", ");
}

interface SavePresetFormProps {
  command: CommandDefinition;
  params: Record<string, string>;
  onSaved?: (presets: ToolPreset[]) => void;
}

export function SavePresetForm({ command, params, onSaved }: SavePresetFormProps) {
  const { pop } = useNavigation();

  async function handleSubmit(values: { name: string }) {
    const name = (values.name ?? "").trim();
    if (!name) {
      await showFailureToast("Preset name is required.", { title: "Missing Name" });
      return;
    }
    let overwrite = false;
    try {
      let updated: ToolPreset[];
      try {
        updated = await saveToolPreset(command, name, params);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (!/already exists/i.test(message)) {
          throw err;
        }
        const confirmed = await confirmAlert({
          title: `Overwrite preset "${name}"?`,
          message: "A preset with this name already exists for this command. Replace its saved parameters?",
          primaryAction: { title: "Overwrite", style: Alert.ActionStyle.Destructive },
        });
        if (!confirmed) {
          return;
        }
        overwrite = true;
        updated = await saveToolPreset(command, name, params, { overwrite: true });
      }
      onSaved?.(updated);
      await showToast({
        style: Toast.Style.Success,
        title: overwrite ? "Preset overwritten" : "Preset saved",
        message: name,
      });
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to save preset" });
    }
  }

  return (
    <Form
      navigationTitle={`Save Preset — ${command.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Preset" icon={Icon.SaveDocument} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Command" text={command.title} />
      <Form.TextField id="name" title="Preset Name" placeholder="e.g. ISO Date, SQL Clean" autoFocus />
      <Form.Description title="Parameters" text={formatPresetSummary(params)} />
    </Form>
  );
}

interface RenamePresetFormProps {
  preset: ToolPreset;
  onRenamed: () => Promise<void> | void;
}

function RenamePresetForm({ preset, onRenamed }: RenamePresetFormProps) {
  const { pop } = useNavigation();

  async function handleSubmit(values: { name: string }) {
    const name = (values.name ?? "").trim();
    if (!name) {
      await showFailureToast("Preset name is required.", { title: "Missing Name" });
      return;
    }
    try {
      await renameToolPresetById(preset.id, name);
      await onRenamed();
      await showToast({ style: Toast.Style.Success, title: "Preset renamed", message: name });
      pop();
    } catch (err) {
      await showFailureToast(err, { title: "Failed to rename preset" });
    }
  }

  return (
    <Form
      navigationTitle={`Rename Preset`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Rename Preset" icon={Icon.Pencil} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="New Name" defaultValue={preset.name} autoFocus />
    </Form>
  );
}

interface ManagePresetsListProps {
  command: CommandDefinition;
  onLoadPreset: (preset: ToolPreset) => void;
  onPresetsChanged?: (presets: ToolPreset[]) => void;
}

export function ManagePresetsList({ command, onLoadPreset, onPresetsChanged }: ManagePresetsListProps) {
  const { push, pop } = useNavigation();
  const [presets, setPresets] = useState<ToolPreset[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      const loaded = await getToolPresets(command.id);
      setPresets(loaded);
      onPresetsChanged?.(loaded);
    } catch (err) {
      await showFailureToast(err, { title: "Failed to load presets" });
    } finally {
      setIsLoading(false);
    }
  }, [command.id, onPresetsChanged]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function handleDuplicate(preset: ToolPreset) {
    try {
      await duplicateToolPresetById(preset.id);
      await reload();
      await showToast({ style: Toast.Style.Success, title: "Preset duplicated", message: preset.name });
    } catch (err) {
      await showFailureToast(err, { title: "Failed to duplicate preset" });
    }
  }

  async function handleDelete(preset: ToolPreset) {
    const confirmed = await confirmAlert({
      title: `Delete preset "${preset.name}"?`,
      message: "This saved parameter preset will be permanently removed.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    try {
      await deleteToolPresetById(preset.id);
      await reload();
      await showToast({ style: Toast.Style.Success, title: "Preset deleted", message: preset.name });
    } catch (err) {
      await showFailureToast(err, { title: "Failed to delete preset" });
    }
  }

  return (
    <List navigationTitle={`Presets — ${command.title}`} isLoading={isLoading} searchBarPlaceholder="Search presets...">
      {presets.length === 0 ? (
        <List.EmptyView
          title="No Saved Presets"
          description="Use Save Current as Preset to create reusable parameter configurations."
          icon={Icon.Bookmark}
        />
      ) : (
        presets.map((preset) => (
          <List.Item
            key={preset.id}
            title={preset.name}
            subtitle={formatPresetSummary(preset.params)}
            icon={Icon.Bookmark}
            actions={
              <ActionPanel>
                <Action
                  title="Load Preset"
                  icon={Icon.Download}
                  onAction={() => {
                    onLoadPreset(preset);
                    pop();
                  }}
                />
                <Action
                  title="Rename Preset"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  onAction={() => push(<RenamePresetForm preset={preset} onRenamed={reload} />)}
                />
                <Action
                  title="Duplicate Preset"
                  icon={Icon.Duplicate}
                  shortcut={Keyboard.Shortcut.Common.Duplicate}
                  onAction={() => void handleDuplicate(preset)}
                />
                <Action
                  title="Delete Preset"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => void handleDelete(preset)}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
