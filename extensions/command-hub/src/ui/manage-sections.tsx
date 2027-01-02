import { Action, ActionPanel, Alert, confirmAlert, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useState } from "react";
import { deleteSection, moveSection, sectionItemCounts, type SectionDeleteMode } from "../domain/operations";
import { createSection, updateSection } from "../domain/operations";
import { sortSections } from "../domain/order";
import type { HubConfig, HubSection } from "../domain/types";
import { SectionForm, type SectionInput } from "./section-form";
import { sectionIcon } from "./icons";
import { showError, showSuccess } from "./toast";

interface ManageSectionsProps {
  config: HubConfig;
  updateConfig: (next: HubConfig | ((current: HubConfig) => HubConfig)) => Promise<void>;
}

interface DeleteSectionFormProps {
  config: HubConfig;
  section: HubSection;
  updateConfig: (next: HubConfig | ((current: HubConfig) => HubConfig)) => Promise<void>;
}

type DeleteMode = "delete" | "move";

type DeleteValues = {
  mode: DeleteMode;
  targetSectionId: string;
};

function DeleteSectionForm({ config, section, updateConfig }: DeleteSectionFormProps) {
  const { pop } = useNavigation();
  const otherSections = sortSections(config.sections.filter((candidate) => candidate.id !== section.id));
  const itemCount = config.items.filter((item) => item.sectionId === section.id).length;
  const [mode, setMode] = useState<DeleteMode>(otherSections.length > 0 ? "move" : "delete");

  async function handleSubmit(values: DeleteValues) {
    const selectedMode: DeleteMode = values.mode === "delete" || values.mode === "move" ? values.mode : mode;
    const targetSection = otherSections.find((candidate) => candidate.id === values.targetSectionId);
    const deleteMode: SectionDeleteMode =
      selectedMode === "move" && targetSection
        ? { mode: "move-items", targetSectionId: targetSection.id }
        : { mode: "delete-items" };

    const countLabel = `${itemCount} ${itemCount === 1 ? "item" : "items"}`;
    const message =
      deleteMode.mode === "move-items" && targetSection
        ? `${countLabel} will be moved to "${targetSection.title}", then "${section.title}" will be deleted.`
        : `${countLabel} will be deleted together with the section. This cannot be undone.`;

    const confirmed = await confirmAlert({
      icon: Icon.Trash,
      title: `Delete "${section.title}"?`,
      message,
      primaryAction: { title: "Delete Section", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Cancel" },
    });
    if (!confirmed) return false;

    try {
      await updateConfig((current) => deleteSection(current, section.id, deleteMode));
      await showSuccess("Section deleted", message);
      pop();
    } catch (error) {
      await showError("Could not delete section", error);
      return false;
    }
  }

  return (
    <Form
      navigationTitle={`Delete ${section.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm<DeleteValues>
            title="Continue…"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title={`Delete "${section.title}"`}
        text={`This section contains ${itemCount} ${itemCount === 1 ? "item" : "items"}. Choose what happens to them before the section is removed.`}
      />
      <Form.Dropdown
        id="mode"
        title="Contents"
        defaultValue={mode}
        onChange={(value) => setMode(value === "delete" ? "delete" : "move")}
      >
        {otherSections.length > 0 && (
          <Form.Dropdown.Item value="move" title="Move items to another section" icon={Icon.ArrowRight} />
        )}
        <Form.Dropdown.Item value="delete" title="Delete items too" icon={Icon.Trash} />
      </Form.Dropdown>
      {mode === "move" && otherSections.length > 0 && (
        <Form.Dropdown id="targetSectionId" title="Move To" defaultValue={otherSections[0]?.id ?? ""}>
          {otherSections.map((candidate) => (
            <Form.Dropdown.Item
              key={candidate.id}
              value={candidate.id}
              title={candidate.title}
              icon={sectionIcon(candidate.icon)}
            />
          ))}
        </Form.Dropdown>
      )}
    </Form>
  );
}

export function ManageSections({ config, updateConfig }: ManageSectionsProps) {
  const { push } = useNavigation();
  const sections = sortSections(config.sections);
  const counts = sectionItemCounts(config);

  async function handleDelete(section: HubSection, count: number) {
    if (count > 0) return;

    const confirmed = await confirmAlert({
      icon: Icon.Trash,
      title: `Delete "${section.title}"?`,
      message: "This section is empty and will be removed.",
      primaryAction: { title: "Delete Section", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Cancel" },
    });
    if (!confirmed) return;
    try {
      await updateConfig((current) => deleteSection(current, section.id, { mode: "delete-items" }));
      await showSuccess("Section deleted");
    } catch (error) {
      await showError("Could not delete section", error);
    }
  }

  async function handleDeleteNonEmpty(section: HubSection) {
    const count = counts.get(section.id) ?? 0;
    if (count === 0) {
      await handleDelete(section, 0);
    }
  }

  async function create(input: SectionInput) {
    await updateConfig((current) => createSection(current, input));
    await showSuccess("Section created");
  }

  async function update(section: HubSection, input: SectionInput) {
    await updateConfig((current) => updateSection(current, section.id, input));
    await showSuccess("Section updated");
  }

  async function move(section: HubSection, direction: "up" | "down") {
    try {
      await updateConfig((current) => moveSection(current, section.id, direction));
    } catch (error) {
      await showError("Could not reorder section", error);
    }
  }

  const createAction = (
    <Action.Push
      title="Create Section"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<SectionForm onSubmit={create} />}
    />
  );

  return (
    <List
      navigationTitle="Manage Sections"
      filtering={{ keepSectionOrder: true }}
      searchBarPlaceholder="Search sections"
      actions={<ActionPanel>{createAction}</ActionPanel>}
    >
      {sections.map((section, index) => {
        const count = counts.get(section.id) ?? 0;
        return (
          <List.Item
            key={section.id}
            id={section.id}
            title={section.title}
            subtitle={`${count} ${count === 1 ? "item" : "items"}`}
            icon={sectionIcon(section.icon)}
            keywords={section.aliases}
            accessories={[{ text: count > 0 ? "Non-empty" : "Empty" }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Edit Section"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={<SectionForm section={section} onSubmit={(input) => update(section, input)} />}
                />
                {createAction}
                <ActionPanel.Section>
                  {index > 0 && (
                    <Action
                      title="Move up"
                      icon={Icon.ArrowUp}
                      shortcut={Keyboard.Shortcut.Common.MoveUp}
                      onAction={() => void move(section, "up")}
                    />
                  )}
                  {index < sections.length - 1 && (
                    <Action
                      title="Move Down"
                      icon={Icon.ArrowDown}
                      shortcut={Keyboard.Shortcut.Common.MoveDown}
                      onAction={() => void move(section, "down")}
                    />
                  )}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  {count > 0 ? (
                    <Action
                      title="Delete Section…"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={() =>
                        push(<DeleteSectionForm config={config} section={section} updateConfig={updateConfig} />)
                      }
                    />
                  ) : (
                    <Action
                      title="Delete Empty Section"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={() => void handleDeleteNonEmpty(section)}
                    />
                  )}
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
      {sections.length === 0 && (
        <List.EmptyView
          icon={Icon.Folder}
          title="No sections"
          description="Create a section to start organizing your items."
          actions={<ActionPanel>{createAction}</ActionPanel>}
        />
      )}
    </List>
  );
}
