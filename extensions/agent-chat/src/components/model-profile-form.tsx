import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { providerPresets, fetchModelCatalog } from "../lib/model-catalog";
import { randomUUID } from "node:crypto";
import { type ModelOptions, type Profile, editedApiKey } from "../lib/model";
import { ModelOptionsForm } from "./model-options-form";
import { validateProfile } from "../lib/settings";
import { useConnectionTest } from "../hooks/use-connection-test";

type ProfileFields = {
  name: string;
  endpoint: string;
  model: string;
  apiKey?: string;
  removeKey?: boolean;
  systemPrompt?: string;
};

// Mounted afresh when the destination or credentials change. Only query once
// the user reaches the picker, never while they type a host or a password.
function CatalogField({
  endpoint,
  getKey,
  model,
  select,
}: {
  endpoint: string;
  getKey: () => string | undefined;
  model: string;
  select: (model: string) => void;
}) {
  const [focused, setFocused] = useState(false);
  const abortable = useRef<AbortController>(null);
  const { data, isLoading, error } = usePromise(
    async () =>
      fetchModelCatalog(endpoint, getKey(), abortable.current!.signal),
    [],
    { execute: focused, abortable, onError: () => undefined },
  );
  return (
    <Form.Dropdown
      id="catalogChoice"
      title="Provider Models"
      placeholder="Search models…"
      onFocus={() => setFocused(true)}
      value={data?.includes(model) ? `id:${model}` : "manual"}
      onChange={(choice) => {
        if (choice.startsWith("id:")) select(choice.slice(3));
      }}
    >
      <Form.Dropdown.Item
        value="manual"
        title={
          isLoading
            ? "Loading models…"
            : error
              ? "List unavailable — enter Model ID below"
              : data?.length === 0
                ? "No models found — enter Model ID below"
                : "Browse models or enter Model ID below"
        }
      />
      {data?.map((id) => (
        <Form.Dropdown.Item key={id} value={`id:${id}`} title={id} />
      ))}
    </Form.Dropdown>
  );
}

export function ProfileEditor({
  profile,
  save,
}: {
  profile?: Profile;
  save: (profile: Profile) => Promise<boolean>;
}) {
  const { pop } = useNavigation();
  const [endpoint, setEndpoint] = useState<string>(
    profile?.endpoint ?? providerPresets[0].endpoint,
  );
  const preset = providerPresets.find((p) => p.endpoint === endpoint);
  const [name, setName] = useState(profile?.name ?? providerPresets[0].name);
  const [model, setModel] = useState<string>(
    profile?.model ?? providerPresets[0].model,
  );
  const [options, setOptions] = useState<ModelOptions>({
    parameters: profile?.parameters,
    pricing: profile?.pricing,
    includeUsage: profile?.includeUsage ?? true,
  });
  const [key, setKey] = useState("");
  const [removeKey, setRemoveKey] = useState(false);
  const [revision, invalidateCatalog] = useState(0);
  function changeEndpoint(next: string) {
    if (next === endpoint) return;
    setEndpoint(next);
    setKey("");
    invalidateCatalog((v) => v + 1);
  }
  const testConnection = useConnectionTest();
  function configFromFields(fields: ProfileFields) {
    return {
      endpoint: fields.endpoint.trim(),
      model: fields.model.trim(),
      apiKey: editedApiKey(
        profile,
        fields.endpoint,
        fields.apiKey,
        Boolean(fields.removeKey),
      ),
      systemPrompt: fields.systemPrompt?.trim() || undefined,
      ...options,
    };
  }
  async function submit(fields: ProfileFields) {
    try {
      const next = validateProfile({
        ...configFromFields(fields),
        id: profile?.id ?? randomUUID(),
        name: fields.name.trim(),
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
          <Action.Push
            title="Edit Model Options"
            icon={Icon.Gear}
            target={
              <ModelOptionsForm
                options={options}
                save={(next) => {
                  setOptions(next);
                  return true;
                }}
              />
            }
          />
          <Action.SubmitForm
            title="Test Model Connection"
            icon={Icon.Network}
            onSubmit={async (fields: ProfileFields) => {
              try {
                await testConnection(configFromFields(fields));
              } catch (error) {
                await showFailureToast(error, {
                  title: "Invalid model configuration",
                });
              }
              return false;
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="provider"
        title="Provider Preset"
        value={preset?.endpoint ?? "custom"}
        onChange={(value) => {
          if (value === (preset?.endpoint ?? "custom")) return;
          const next = providerPresets.find((p) => p.endpoint === value);
          if (!profile && (!name || name === preset?.name))
            setName(next?.name ?? "");
          changeEndpoint(next?.endpoint ?? "");
          setModel(next?.model ?? "");
        }}
      >
        {providerPresets.map((p) => (
          <Form.Dropdown.Item
            key={p.endpoint}
            value={p.endpoint}
            title={p.name}
          />
        ))}
        <Form.Dropdown.Item
          value="custom"
          title="Custom OpenAI-Compatible Service"
        />
      </Form.Dropdown>
      <Form.TextField
        id="name"
        title="Name"
        value={name}
        onChange={setName}
        placeholder="My local model"
        autoFocus
      />
      <Form.TextField
        id="endpoint"
        title="API Endpoint"
        value={endpoint}
        onChange={changeEndpoint}
        placeholder="https://api.example.com/v1"
      />
      <Form.PasswordField
        id="apiKey"
        title="API Key"
        value={key}
        onChange={(text) => {
          setKey(text);
          invalidateCatalog((v) => v + 1);
        }}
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
          value={removeKey}
          onChange={(checked) => {
            setRemoveKey(checked);
            invalidateCatalog((v) => v + 1);
          }}
        />
      )}
      <CatalogField
        key={revision}
        endpoint={endpoint}
        getKey={() => editedApiKey(profile, endpoint, key, removeKey)}
        model={model}
        select={setModel}
      />
      <Form.TextField
        id="model"
        title="Model ID"
        value={model}
        onChange={setModel}
        placeholder="Select above or enter a chat model ID"
      />
      <Form.Description text="Changing the endpoint clears the previous key unless you enter a new one. Credentials are saved with this profile in Raycast's encrypted local storage." />
      <Form.TextArea
        id="systemPrompt"
        title="System Prompt"
        defaultValue={profile?.systemPrompt}
        placeholder="Answer concisely and clearly."
      />
      <Form.Description text="Use Actions → Edit Model Options for sampling parameters, token usage, and prices." />
    </Form>
  );
}
