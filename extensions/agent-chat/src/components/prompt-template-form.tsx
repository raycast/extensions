import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { randomUUID } from "node:crypto";
import { type Profile, DEFAULT_PROFILE_ID } from "../lib/model";
import { type PromptTemplate, validateTemplate } from "../lib/settings";

type TemplateFields = { name: string; prompt: string; profileId: string };
export function TemplateEditor({
  template,
  profiles,
  save,
}: {
  template?: PromptTemplate;
  profiles: Profile[];
  save: (template: PromptTemplate) => Promise<boolean>;
}) {
  const { pop } = useNavigation();
  async function submit(fields: TemplateFields) {
    try {
      const next = validateTemplate({
        id: template?.id ?? randomUUID(),
        name: fields.name.trim(),
        prompt: fields.prompt.trim(),
        profileId:
          fields.profileId === DEFAULT_PROFILE_ID
            ? undefined
            : fields.profileId,
      });
      if (await save(next)) {
        pop();
        return true;
      }
    } catch (e) {
      await showToast(
        Toast.Style.Failure,
        "Invalid prompt template",
        e instanceof Error ? e.message : String(e),
      );
    }
    return false;
  }
  return (
    <Form
      navigationTitle={
        template ? "Edit Prompt Template" : "New Prompt Template"
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Template"
            icon={Icon.CheckCircle}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        defaultValue={template?.name}
        autoFocus
      />
      <Form.TextArea
        id="prompt"
        title="Instructions"
        defaultValue={template?.prompt}
        placeholder="Describe how to process the selected text."
      />
      <Form.Description text="The selected text is sent as a user message, not embedded in the system prompt. Use {{language}} to insert your preferred translation language." />
      <Form.Dropdown
        id="profileId"
        title="Model Profile"
        defaultValue={template?.profileId ?? DEFAULT_PROFILE_ID}
      >
        {profiles.map((profile) => (
          <Form.Dropdown.Item
            key={profile.id}
            value={profile.id}
            title={profile.name}
          />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
