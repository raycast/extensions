import {
  ActionPanel,
  Action,
  List,
  Form,
  Toast,
  showToast,
  Clipboard,
  showHUD,
  useNavigation,
  confirmAlert,
  Alert,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState, useEffect } from "react";
import { deleteReplacement, loadReplacements, notifySystem, Replacement, saveReplacements } from "./replacements";

// MARK: - Form

function ReplacementForm({ initial, onSave }: { initial?: Replacement; onSave: () => void }) {
  const { pop } = useNavigation();

  async function handleSubmit(values: { phrase: string; replacement: string }) {
    const phrase = values.phrase.trim();
    const replacement = values.replacement; // preserve intentional leading/trailing spaces
    if (!phrase) {
      await showToast({ style: Toast.Style.Failure, title: "Shortcut cannot be empty" });
      return;
    }
    try {
      saveReplacements([{ phrase, replacement, previous: initial }]);
      notifySystem();
      await showToast({ style: Toast.Style.Success, title: initial ? "Replacement updated" : "Replacement added" });
      pop();
    } catch (error) {
      showFailureToast(error, { title: "Failed to save replacement" });
    } finally {
      onSave();
    }
  }

  return (
    <Form
      navigationTitle={initial ? "Edit Replacement" : "Add Replacement"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="phrase" title="Shortcut" placeholder="abbr" defaultValue={initial?.phrase} />
      <Form.TextArea
        id="replacement"
        title="Expands To"
        placeholder="the full text"
        defaultValue={initial?.replacement}
      />
    </Form>
  );
}

// MARK: - Main list

export default function ManageTextReplacements() {
  const [replacements, setReplacements] = useState<Replacement[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  function refresh() {
    setIsLoading(true);
    try {
      setReplacements(loadReplacements());
    } catch (error) {
      showFailureToast(error, { title: "Failed to load replacements" });
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function handleDelete(item: Replacement) {
    const confirmed = await confirmAlert({
      title: `Delete "${item.phrase}"?`,
      message: "This will remove it from System Settings too.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      deleteReplacement(item);
      notifySystem();
      await showToast({ style: Toast.Style.Success, title: `Deleted "${item.phrase}"` });
    } catch (error) {
      showFailureToast(error, { title: "Failed to delete replacement" });
    } finally {
      refresh();
    }
  }

  return (
    <List searchBarPlaceholder="Search shortcuts…" isLoading={isLoading}>
      {!isLoading && replacements.length === 0 && (
        <List.EmptyView
          title="No Text Replacements"
          description="Press ⌘N to add your first shortcut"
          actions={
            <ActionPanel>
              <Action.Push
                title="Add New"
                shortcut={{ modifiers: ["cmd"], key: "n" }}
                target={<ReplacementForm onSave={refresh} />}
              />
            </ActionPanel>
          }
        />
      )}
      <List.Section title="Replacements" subtitle={`${replacements.length}`}>
        {replacements.map((item) => (
          <List.Item
            key={item.dbPK}
            title={item.phrase}
            subtitle={item.replacement}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action
                    title="Copy Expansion"
                    onAction={async () => {
                      await Clipboard.copy(item.replacement);
                      await showHUD(`Copied expansion for "${item.phrase}"`);
                    }}
                  />
                  <Action
                    title="Paste Expansion"
                    onAction={async () => {
                      await Clipboard.paste(item.replacement);
                      await showHUD(`Pasted expansion for "${item.phrase}"`);
                    }}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action.Push
                    title="Edit"
                    shortcut={{ modifiers: ["cmd"], key: "e" }}
                    target={<ReplacementForm initial={item} onSave={refresh} />}
                  />
                  <Action.Push
                    title="Add New"
                    shortcut={{ modifiers: ["cmd"], key: "n" }}
                    target={<ReplacementForm onSave={refresh} />}
                  />
                  <Action
                    title="Delete"
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => handleDelete(item)}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
