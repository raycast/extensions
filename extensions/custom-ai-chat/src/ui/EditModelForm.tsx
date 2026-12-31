import { Action, ActionPanel, Alert, Form, Icon, Toast, confirmAlert, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useMemo, useState } from "react";
import { loadModelCatalogSync, normalizeBaseUrl } from "../config/providers";
import { updateModelInProvidersYaml, deriveProviderIdentity } from "../config/providers-writer";
import { getKeyOptions, NO_KEY_VALUE, parseKeyValue } from "../lib/api-key-options";
import type { ModelRef } from "../types";
import { ApiKeyFields } from "./ApiKeyFields";

export interface ModelLocator {
  providerId: string;
  modelId: string;
}

interface EditModelFormProps {
  model: ModelRef;
  onSaved: (locator: ModelLocator) => void | Promise<void>;
  onDelete: () => Promise<boolean>;
}

function resolveEditGroupLabel(baseUrl: string, originalBaseUrl: string, currentName: string) {
  const normalized = normalizeBaseUrl(baseUrl);
  if (normalizeBaseUrl(baseUrl) === normalizeBaseUrl(originalBaseUrl)) {
    return { label: "Group", text: currentName };
  }
  if (!normalized) {
    return { label: "Group", text: "Grouped by Base URL" };
  }
  const catalog = loadModelCatalogSync();
  if (catalog.status === "ready") {
    const matched = catalog.models.find((model) => normalizeBaseUrl(model.baseUrl) === normalized);
    if (matched) {
      return { label: "Moving to", text: matched.providerName };
    }
  }
  try {
    return { label: "New group", text: deriveProviderIdentity(normalized).name };
  } catch {
    return { label: "Group", text: "Grouped by Base URL" };
  }
}

export function EditModelForm({ model, onSaved, onDelete }: EditModelFormProps) {
  const { pop } = useNavigation();
  const [baseUrl, setBaseUrl] = useState(model.baseUrl);
  const [apiKey, setApiKey] = useState(model.apiKey ?? "");
  const [useExistingKey, setUseExistingKey] = useState(false);
  const [selectedAlias, setSelectedAlias] = useState(NO_KEY_VALUE);
  const [applyToAll, setApplyToAll] = useState(false);

  const keyOptions = useMemo(() => getKeyOptions(baseUrl), [baseUrl]);
  const groupInfo = useMemo(
    () => resolveEditGroupLabel(baseUrl, model.baseUrl, model.providerName),
    [baseUrl, model.baseUrl, model.providerName],
  );
  const addressChanged = normalizeBaseUrl(baseUrl) !== normalizeBaseUrl(model.baseUrl);
  const showApplyToAll = useMemo(() => {
    if (addressChanged) {
      return false;
    }
    const catalog = loadModelCatalogSync();
    if (catalog.status !== "ready") {
      return false;
    }
    const normalized = normalizeBaseUrl(baseUrl);
    return catalog.models.filter((m) => normalizeBaseUrl(m.baseUrl) === normalized).length >= 2;
  }, [baseUrl, addressChanged]);

  function handleBaseUrlChange(value: string) {
    setBaseUrl(value);
    const changed = normalizeBaseUrl(value) !== normalizeBaseUrl(model.baseUrl);
    if (changed) {
      if (apiKey) {
        setApiKey("");
        void showToast({ style: Toast.Style.Success, title: "API key cleared for new address" });
      }
      // Always reset the key source so no alias from the old group can leak through.
      setUseExistingKey(false);
      setSelectedAlias(NO_KEY_VALUE);
      setApplyToAll(false);
    } else if (!apiKey) {
      setApiKey(model.apiKey ?? "");
    }
  }

  async function handleDelete() {
    // onDelete already pops the navigation stack on success.
    await onDelete();
  }

  async function handleSubmit(values: Form.Values) {
    const nextBaseUrl = baseUrl.trim();
    const modelId = String(values.modelId ?? "").trim();
    if (!modelId || !nextBaseUrl) {
      await showToast({ style: Toast.Style.Failure, title: "Model ID and Base URL are required" });
      return false;
    }
    const keyInput = apiKey.trim();
    const noKeySelected = useExistingKey && selectedAlias === NO_KEY_VALUE;
    const source = useExistingKey && selectedAlias !== NO_KEY_VALUE ? parseKeyValue(selectedAlias) : undefined;
    const sourceAlias = source?.alias;
    const newKeyValue = !useExistingKey ? keyInput : sourceAlias ? "(existing key)" : "";

    if (applyToAll && showApplyToAll) {
      const confirmed = await confirmAlert({
        title: newKeyValue
          ? "Apply this key to all models in this group?"
          : "Remove keys from all models in this group?",
        message: "Each model keeps its own key entry; only the values are updated.",
        primaryAction: {
          title: "Apply to All",
          style: newKeyValue ? Alert.ActionStyle.Default : Alert.ActionStyle.Destructive,
        },
      });
      if (!confirmed) {
        return false;
      }
    }

    try {
      const result = await updateModelInProvidersYaml(
        {
          baseUrl: nextBaseUrl,
          modelId,
          displayName: String(values.displayName ?? "").trim(),
          apiKey: !useExistingKey ? keyInput || undefined : undefined,
          clearApiKey: (!useExistingKey && !keyInput && !!model.apiKey) || noKeySelected,
          sourceAlias,
          sourceProviderId: source?.providerId,
          applyToAll: applyToAll && showApplyToAll,
        },
        { providerId: model.providerId, modelId: model.modelId },
      );

      await showToast({ style: Toast.Style.Success, title: "Model updated" });
      await onSaved({ providerId: result.providerId, modelId: result.modelId });
      pop();
      return true;
    } catch (error) {
      await showFailureToast(error, { title: "Failed to update model" });
      return false;
    }
  }

  return (
    <Form
      navigationTitle="Edit Model"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Model" icon={Icon.SaveDocument} onSubmit={handleSubmit} />
          <Action
            title="Delete Model"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            onAction={() => void handleDelete()}
          />
        </ActionPanel>
      }
    >
      <Form.Description title={groupInfo.label} text={groupInfo.text} />
      <Form.TextField
        id="displayName"
        title="Display Name"
        defaultValue={model.modelName === model.modelId ? "" : model.modelName}
        placeholder="e.g. GPT-6.3 Astra"
        info="Optional; how the model appears in lists (defaults to Model ID)"
      />
      <Form.TextField
        id="modelId"
        title="Model ID"
        defaultValue={model.modelId}
        placeholder="e.g. your-model-id"
        info="The model identifier your provider expects"
      />
      <Form.TextField
        id="baseUrl"
        title="Base URL"
        value={baseUrl}
        onChange={handleBaseUrlChange}
        placeholder="e.g. https://api.example.com/v1"
        info="Changing this moves the model to another group"
      />
      <ApiKeyFields
        keyOptions={keyOptions}
        useExistingKey={useExistingKey}
        selectedAlias={selectedAlias}
        apiKey={apiKey}
        onUseExistingKeyChange={setUseExistingKey}
        onSelectedAliasChange={setSelectedAlias}
        onApiKeyChange={setApiKey}
      />
      {showApplyToAll ? (
        <Form.Checkbox
          id="applyToAll"
          label="Apply this key to all models in this group"
          value={applyToAll}
          onChange={setApplyToAll}
          info="All models keep their own key entries"
        />
      ) : null}
    </Form>
  );
}
