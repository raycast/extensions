import { useState } from "react";
import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import type { HubSection } from "../domain/types";
import { MAX_TITLE_LENGTH } from "../domain/types";
import { splitList } from "../utils/strings";
import { ICON_OPTIONS } from "./icons";
import { showError } from "./toast";

export interface SectionInput {
  title: string;
  icon: string;
  aliases: string[];
}

interface SectionFormProps {
  section?: HubSection;
  onSubmit: (input: SectionInput) => Promise<void>;
}

interface Values {
  title: string;
  icon: string;
  aliases: string;
}

export function SectionForm({ section, onSubmit }: SectionFormProps) {
  const { pop } = useNavigation();
  const [titleError, setTitleError] = useState<string>();

  async function handleSubmit(values: Values) {
    const title = values.title.trim();
    if (!title) {
      setTitleError("A section needs a title.");
      return false;
    }
    try {
      await onSubmit({
        title,
        icon: values.icon || "folder",
        aliases: splitList(values.aliases ?? ""),
      });
      pop();
    } catch (error) {
      await showError("Could not save section", error);
      return false;
    }
  }

  return (
    <Form
      navigationTitle={section ? `Edit ${section.title}` : "Create Section"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={section ? "Save Section" : "Create Section"}
            icon={section ? Icon.Checkmark : Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Title"
        placeholder="e.g. Data Analytics"
        defaultValue={section?.title ?? ""}
        error={titleError}
        onChange={() => setTitleError(undefined)}
        autoFocus
      />
      <Form.Dropdown id="icon" title="Icon" defaultValue={section?.icon ?? "folder"}>
        {ICON_OPTIONS.map((option) => (
          <Form.Dropdown.Item key={option.key} value={option.key} title={option.label} icon={option.icon} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="aliases"
        title="Aliases"
        placeholder="Comma-separated, e.g. data, analytics"
        defaultValue={section?.aliases.join(", ") ?? ""}
        info={`Optional. Extra search terms for this section (max ${MAX_TITLE_LENGTH} characters per alias).`}
      />
      <Form.Description title="Tip" text="Items can be moved between sections from the main list or the item editor." />
    </Form>
  );
}
