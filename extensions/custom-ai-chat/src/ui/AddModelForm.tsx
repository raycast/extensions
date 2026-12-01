import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { addModelToProvidersYaml, deriveProviderIdentity } from "../config/providers-writer";
import { loadModelCatalogSync, normalizeBaseUrl } from "../config/providers";
import { getKeyOptions, NO_KEY_VALUE } from "../lib/api-key-options";
import { ApiKeyFields } from "./ApiKeyFields";

interface AddModelFormProps {
  onSaved: () => void | Promise<void>;
  onDone?: () => void;
  initialValues?: Form.Values;
  enableDrafts?: boolean;
  navigationTitle?: string;
}

interface AddModelValues extends Form.Values {
  baseUrl: string;
  modelId: string;
}

interface GroupInfo {
  matched?: string;
  suggested?: string;
}

function resolveAddGroup(baseUrl: string): GroupInfo {
  const normalized = normalizeBaseUrl(baseUrl);
  if (!normalized) {
    return {};
  }
  const catalog = loadModelCatalogSync();
  if (catalog.status === "ready") {
    const matched = catalog.models.find((model) => normalizeBaseUrl(model.baseUrl) === normalized);
    if (matched) {
      return { matched: matched.providerName };
    }
  }
  try {
    return { suggested: deriveProviderIdentity(normalized).name };
  } catch {
    return {};
  }
}

export function AddModelForm({ onSaved, onDone, initialValues, enableDrafts, navigationTitle }: AddModelFormProps) {
  const { pop } = useNavigation();
  const [baseUrl, setBaseUrl] = useState(typeof initialValues?.baseUrl === "string" ? initialValues.baseUrl : "");
  const [useExistingKey, setUseExistingKey] = useState(false);
  const [apiKey, setApiKey] = useState(typeof initialValues?.apiKey === "string" ? initialValues.apiKey : "");
  const [selectedAlias, setSelectedAlias] = useState(NO_KEY_VALUE);

  const keyOptions = useMemo(() => getKeyOptions(baseUrl), [baseUrl]);
  const groupInfo = useMemo(() => resolveAddGroup(baseUrl), [baseUrl]);

  useEffect(() => {
    setSelectedAlias(keyOptions[0]?.alias ?? NO_KEY_VALUE);
  }, [baseUrl, keyOptions]);

  const { handleSubmit, itemProps } = useForm<AddModelValues>({
    initialValues: {
      baseUrl,
      modelId: typeof initialValues?.modelId === "string" ? initialValues.modelId : "",
    },
    validation: {
      baseUrl: FormValidation.Required,
      modelId: FormValidation.Required,
    },
    async onSubmit(values) {
      try {
        const trimmedNewKey = apiKey.trim();
        await addModelToProvidersYaml({
          baseUrl: values.baseUrl.trim(),
          modelId: values.modelId.trim(),
          apiKey: !useExistingKey && trimmedNewKey ? trimmedNewKey : undefined,
          sourceAlias: useExistingKey && selectedAlias !== NO_KEY_VALUE ? selectedAlias : undefined,
        });

        await showToast({ style: Toast.Style.Success, title: "Model added" });
        await onSaved();
        if (onDone) {
          onDone();
        } else {
          pop();
        }
        return true;
      } catch (error) {
        await showFailureToast(error, { title: "Failed to add model" });
        return false;
      }
    },
  });

  return (
    <Form
      enableDrafts={enableDrafts}
      navigationTitle={navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Model" icon={Icon.SaveDocument} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Group"
        text={
          groupInfo.matched
            ? `Adding to "${groupInfo.matched}"`
            : groupInfo.suggested
              ? `New group: ${groupInfo.suggested}`
              : "Grouped by Base URL"
        }
      />
      <Form.TextField
        title="Base URL"
        placeholder="e.g. https://api.example.com/v1"
        info="API endpoint, e.g. OpenAI, Ollama, or a gateway"
        {...itemProps.baseUrl}
        onChange={(value) => {
          setBaseUrl(value);
          itemProps.baseUrl.onChange?.(value);
        }}
      />
      <ApiKeyFields
        keyOptions={keyOptions}
        useExistingKey={useExistingKey}
        selectedAlias={selectedAlias}
        apiKey={apiKey}
        passwordPlaceholder="e.g. sk-••••••••••••••••"
        onUseExistingKeyChange={setUseExistingKey}
        onSelectedAliasChange={setSelectedAlias}
        onApiKeyChange={setApiKey}
      />
      <Form.TextField
        title="Model ID"
        placeholder="e.g. your-model-id"
        info="The model identifier your provider expects"
        {...itemProps.modelId}
      />
    </Form>
  );
}
