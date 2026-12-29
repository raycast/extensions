import { Action, ActionPanel, Form, LocalStorage, showToast, Toast, useNavigation } from "@raycast/api";
import { useState } from "react";
import { projectLabel } from "./projects";

interface AliasProps {
  path: string;
  alias?: string;
  onSaved: (alias: string) => void;
}

export function ProjectAliasForm({ path, alias, onSaved }: AliasProps) {
  const { pop } = useNavigation();
  const [saving, setSaving] = useState(false);

  async function save(values: { alias: string }) {
    if (saving) return;
    const name = values.alias.trim();
    setSaving(true);
    try {
      if (name) {
        await LocalStorage.setItem(path, name);
      } else {
        await LocalStorage.removeItem(path);
      }
    } catch (error) {
      setSaving(false);
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Save Alias",
        message: error instanceof Error ? error.message : "Try again later.",
      });
      return false;
    }
    onSaved(name);
    pop();
  }

  return (
    <Form
      navigationTitle="Project Alias"
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Alias" onSubmit={save} />
        </ActionPanel>
      }
    >
      <Form.TextField id="alias" title="Alias" defaultValue={alias ?? ""} placeholder="e.g. Checkout API" autoFocus />
      <Form.Description title="Folder" text={projectLabel(path).subtitle.value} />
      <Form.Description text="Leave the alias blank to restore the folder name. Aliases are saved in Raycast." />
    </Form>
  );
}
