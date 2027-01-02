import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { useState } from "react";
import { performCreate } from "../lib/create-flow";
import { showFailure } from "../lib/feedback";
import { assertWritableFolder } from "../lib/finder/context";
import type { Preferences } from "../lib/prefs";
import { starterContent } from "../lib/templates/content";
import { defaultNameFor } from "../lib/templates/registry";
import type { FileTemplate } from "../lib/templates/types";
import { validateFileName } from "../lib/validation/filename";

interface Props {
  /** Undefined creates a folder. */
  template?: FileTemplate;
  dir: string;
  prefs: Preferences;
}

interface Values {
  name: string;
  includeStarter: boolean;
  content: string;
  folder: string[];
}

export function CreateForm({ template, dir, prefs }: Props) {
  const isFolder = template === undefined;
  const initialName = isFolder ? "untitled folder" : defaultNameFor(template, prefs.defaultFileName);
  const [includeStarter, setIncludeStarter] = useState(prefs.includeStarterContent && Boolean(template?.content));
  const [nameError, setNameError] = useState<string | undefined>();

  async function submit(values: Values) {
    const check = validateFileName(values.name);
    if (!check.ok) {
      setNameError(check.reason);
      return;
    }
    const folder = values.folder[0] ?? dir;
    try {
      await assertWritableFolder(folder);
      if (isFolder) {
        await performCreate({ kind: "folder", dir: folder, name: check.name }, prefs);
        return;
      }
      const content = values.includeStarter
        ? values.content === starterContent(template, initialName, dir, true)
          ? starterContent(template, check.name, folder, true)
          : values.content
        : "";
      await performCreate(
        { kind: "file", dir: folder, name: check.name, content, executable: template.executable },
        prefs,
        { templateId: template.id },
      );
    } catch (error) {
      await showFailure(error);
    }
  }

  return (
    <Form
      navigationTitle={isFolder ? "New Folder" : `New ${template.label}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={isFolder ? "Create Folder" : "Create File"} icon={Icon.Plus} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        placeholder="notes.md"
        id="name"
        title="Name"
        defaultValue={initialName}
        error={nameError}
        onChange={() => nameError && setNameError(undefined)}
      />
      {!isFolder && (
        <Form.Checkbox
          id="includeStarter"
          label="Include starter content"
          value={includeStarter}
          onChange={setIncludeStarter}
        />
      )}
      {!isFolder && includeStarter && (
        <Form.TextArea
          placeholder="Content (optional)"
          id="content"
          title="Content"
          enableMarkdown={false}
          defaultValue={starterContent(template, initialName, dir, true)}
          info="{{name}}, {{folder}}, {{date}} and {{year}} are filled in when you keep the default."
        />
      )}
      <Form.FilePicker
        id="folder"
        title="Folder"
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
        defaultValue={[dir]}
      />
    </Form>
  );
}
