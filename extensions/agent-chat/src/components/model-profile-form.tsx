import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import {
  type ParameterFields,
  type Profile,
  DEFAULT_MODEL,
  editedApiKey,
  numericParameters,
  PARAMETER_SPECS,
  parseOptions,
} from "../lib/model";
import { validateProfile } from "../lib/settings";

type ProfileFields = ParameterFields & {
  name: string;
  endpoint: string;
  model: string;
  apiKey?: string;
  removeKey?: boolean;
  systemPrompt?: string;
};
const numberText = (value: number | undefined) =>
  value === undefined ? "" : String(value);

export function ProfileEditor({
  profile,
  save,
}: {
  profile?: Profile;
  save: (profile: Profile) => Promise<boolean>;
}) {
  const { pop } = useNavigation();
  async function submit(fields: ProfileFields) {
    try {
      const next = validateProfile({
        id: profile?.id ?? randomUUID(),
        name: fields.name.trim(),
        endpoint: fields.endpoint.trim(),
        model: fields.model.trim(),
        apiKey: editedApiKey(
          profile,
          fields.endpoint,
          fields.apiKey,
          Boolean(fields.removeKey),
        ),
        systemPrompt: fields.systemPrompt?.trim() || undefined,
        ...parseOptions(fields),
      });
      if (await save(next)) {
        pop();
        return true;
      }
    } catch (e) {
      await showFailureToast(e, { title: "Invalid model profile" });
    }
    return false;
  }
  return (
    <Form
      navigationTitle={profile ? "Edit Model Profile" : "Add Model Profile"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Profile"
            icon={Icon.CheckCircle}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        defaultValue={profile?.name}
        placeholder="My local model"
        autoFocus
      />
      <Form.TextField
        id="endpoint"
        title="API Endpoint"
        defaultValue={profile?.endpoint ?? "https://api.deepseek.com/v1"}
        placeholder="https://api.example.com/v1"
      />
      <Form.TextField
        id="model"
        title="Model ID"
        defaultValue={profile?.model ?? DEFAULT_MODEL}
        placeholder={DEFAULT_MODEL}
      />
      <Form.PasswordField
        id="apiKey"
        title="API Key"
        placeholder={
          profile?.apiKey
            ? "Leave blank to retain for same endpoint"
            : "Optional bearer token"
        }
      />
      {profile?.apiKey && (
        <Form.Checkbox
          id="removeKey"
          label="Remove saved API key"
          defaultValue={false}
        />
      )}
      <Form.Description text="Changing the endpoint clears the previous key unless you enter a new one. Credentials are saved with this profile in Raycast's encrypted local storage." />
      <Form.TextArea
        id="systemPrompt"
        title="System Prompt"
        defaultValue={profile?.systemPrompt}
        placeholder="Answer concisely and clearly."
      />
      <Form.Separator />
      <Form.Description
        title="Model Parameters"
        text="Leave numeric fields empty to use the provider's defaults. Unsupported options should be left blank."
      />
      {numericParameters.map((key) => (
        <Form.TextField
          key={key}
          id={key}
          title={PARAMETER_SPECS[key].label}
          defaultValue={numberText(profile?.parameters?.[key])}
          placeholder={PARAMETER_SPECS[key].placeholder}
        />
      ))}
      <Form.Dropdown
        id="thinking"
        title="DeepSeek Thinking"
        defaultValue={profile?.parameters?.thinking ?? "default"}
      >
        <Form.Dropdown.Item value="default" title="Provider Default" />
        <Form.Dropdown.Item value="enabled" title="Enabled" />
        <Form.Dropdown.Item value="disabled" title="Disabled" />
      </Form.Dropdown>
      <Form.Checkbox
        id="includeUsage"
        label="Request token usage (stream_options)"
        defaultValue={profile?.includeUsage ?? true}
      />
      <Form.Separator />
      <Form.Description
        title="Estimated Cost"
        text="Optional USD prices per million tokens. Leave blank if unknown; actual charges may differ."
      />
      <Form.TextField
        id="inputPrice"
        title="Input Price"
        defaultValue={numberText(profile?.pricing?.inputPerMillion)}
        placeholder="USD per million, e.g. 2"
      />
      <Form.TextField
        id="cachedInputPrice"
        title="Cached Input Price"
        defaultValue={numberText(profile?.pricing?.cachedInputPerMillion)}
        placeholder="USD per million, e.g. 0.5"
      />
      <Form.TextField
        id="outputPrice"
        title="Output Price"
        defaultValue={numberText(profile?.pricing?.outputPerMillion)}
        placeholder="USD per million, e.g. 4"
      />
    </Form>
  );
}
