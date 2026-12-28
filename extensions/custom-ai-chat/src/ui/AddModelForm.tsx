import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addModelToProvidersYaml, deriveProviderIdentity } from "../config/providers-writer";
import { loadModelCatalogSync, normalizeBaseUrl } from "../config/providers";
import { getKeyOptions, NO_KEY_VALUE, UNAVAILABLE_KEY_VALUE, parseKeyValue } from "../lib/api-key-options";
import { testModelConnection, type ConnectionResult } from "../lib/test-connection";
import type { ModelRef } from "../types";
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
  displayName: string;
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
  const [useExistingKey, setUseExistingKey] = useState(initialValues?.useExistingKey === true);
  const [apiKey, setApiKey] = useState(typeof initialValues?.apiKey === "string" ? initialValues.apiKey : "");
  const [testResult, setTestResult] = useState<ConnectionResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const testingRef = useRef(false);

  const keyOptions = useMemo(() => getKeyOptions(baseUrl), [baseUrl]);
  const [selectedAlias, setSelectedAlias] = useState(() => {
    const saved = typeof initialValues?.existingKey === "string" ? initialValues.existingKey : NO_KEY_VALUE;
    if (saved === NO_KEY_VALUE) {
      return NO_KEY_VALUE;
    }
    return keyOptions.some((option) => option.value === saved) ? saved : UNAVAILABLE_KEY_VALUE;
  });
  const groupInfo = useMemo(() => resolveAddGroup(baseUrl), [baseUrl]);

  useEffect(() => {
    // Keep a restored draft alias only if it is still valid for this Base URL.
    // NO_KEY_VALUE is an explicit "No API Key" choice — preserve it. A saved
    // alias that no longer exists becomes UNAVAILABLE_KEY_VALUE (not a key, not
    // "no key"), so the user must pick again before saving.
    setSelectedAlias((current) => {
      if (current === NO_KEY_VALUE || current === UNAVAILABLE_KEY_VALUE) {
        return current;
      }
      return keyOptions.some((option) => option.value === current) ? current : UNAVAILABLE_KEY_VALUE;
    });
  }, [baseUrl, keyOptions]);

  const { handleSubmit, itemProps, values } = useForm<AddModelValues>({
    initialValues: {
      baseUrl,
      modelId: typeof initialValues?.modelId === "string" ? initialValues.modelId : "",
      displayName: "",
    },
    validation: {
      baseUrl: FormValidation.Required,
      modelId: FormValidation.Required,
    },
    async onSubmit(values) {
      if (useExistingKey && selectedAlias === UNAVAILABLE_KEY_VALUE) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Select an API key first",
          message: "The key saved in this draft is no longer available. Pick another key or choose No API Key.",
        });
        return false;
      }
      try {
        const trimmedNewKey = apiKey.trim();
        const source = useExistingKey && selectedAlias !== NO_KEY_VALUE ? parseKeyValue(selectedAlias) : undefined;
        await addModelToProvidersYaml({
          baseUrl: values.baseUrl.trim(),
          modelId: values.modelId.trim(),
          displayName: values.displayName?.trim() || undefined,
          apiKey: !useExistingKey && trimmedNewKey ? trimmedNewKey : undefined,
          sourceAlias: source?.alias,
          sourceProviderId: source?.providerId,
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

  const testConnection = useCallback(async () => {
    if (testingRef.current) {
      return;
    }
    const modelId = values.modelId?.trim();
    if (!modelId) {
      await showToast({ style: Toast.Style.Failure, title: "Model ID is required" });
      return;
    }
    const keyValue =
      !useExistingKey && apiKey.trim()
        ? apiKey.trim()
        : useExistingKey && selectedAlias !== NO_KEY_VALUE
          ? (keyOptions.find((option) => option.value === selectedAlias)?.key ?? "")
          : "";
    const tempRef: ModelRef = {
      key: "__test__",
      providerId: "__test__",
      providerName: groupInfo.matched ?? groupInfo.suggested ?? "Test",
      modelId,
      modelName: values.displayName?.trim() || modelId,
      baseUrl: values.baseUrl,
      apiKey: keyValue || undefined,
    };
    testingRef.current = true;
    setIsTesting(true);
    setTestResult(null);
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Testing connection…" });
      const result = await testModelConnection(tempRef);
      setTestResult(result);
      toast.style = result.ok ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = result.ok ? "Connection OK" : "Connection failed";
      toast.message = result.message;
    } finally {
      testingRef.current = false;
      setIsTesting(false);
    }
  }, [values, useExistingKey, apiKey, selectedAlias, keyOptions, groupInfo]);

  return (
    <Form
      enableDrafts={enableDrafts}
      navigationTitle={navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Model" icon={Icon.SaveDocument} onSubmit={handleSubmit} />
          <Action
            title={isTesting ? "Testing…" : "Test Connection"}
            icon={Icon.Globe}
            shortcut={{ modifiers: ["cmd"], key: "t" }}
            onAction={() => void testConnection()}
          />
        </ActionPanel>
      }
    >
      {testResult && (
        <Form.Description
          title="Connection Test"
          text={testResult.ok ? `✓ ${testResult.message}` : `✗ ${testResult.message}`}
        />
      )}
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
        title="Display Name"
        placeholder="e.g. GPT-6.3 Astra"
        info="Optional; how the model appears in lists (defaults to Model ID)"
        {...itemProps.displayName}
      />
      <Form.TextField
        title="Model ID"
        placeholder="e.g. your-model-id"
        info="The model identifier your provider expects"
        {...itemProps.modelId}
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
        passwordPlaceholder="e.g. sk-your-api-key"
        onUseExistingKeyChange={setUseExistingKey}
        onSelectedAliasChange={setSelectedAlias}
        onApiKeyChange={setApiKey}
      />
    </Form>
  );
}
